export async function register() {
  if (
    process.env.NEXT_RUNTIME === "nodejs" &&
    process.env.NEXT_PHASE !== "phase-production-build"
  ) {
    const [
      { iniciarWorkerCw },
      { iniciarRelogioAgendamentos },
      { iniciarRelogioPedidosRecebidos },
      { startVirtualWorker },
    ] = await Promise.all([
      import("./connectors/cardapioweb/worker"),
      import("./modules/pdv/services/agendamentos-worker"),
      import("./modules/pdv/services/pedidos-recebidos"),
      import("./modules/crm/services/virtual-worker"),
    ]);
    iniciarWorkerCw();
    iniciarRelogioAgendamentos();
    iniciarRelogioPedidosRecebidos();
    const { channelFor, managementFor } =
      await import("./app/api/atendimento/_costura/providers");
    const { startVirtualNameWorker } =
      await import("./modules/crm/services/virtual-name-worker");
    startVirtualNameWorker(managementFor);
    startVirtualWorker(channelFor);
    const { startVirtualHistoryWorker } =
      await import("./modules/crm/services/virtual-history-worker");
    startVirtualHistoryWorker(managementFor);
    const [{ iniciarRelogioDosLembretes }, { enviarPeloAtendimento }] =
      await Promise.all([
        import("./modules/links/services/avisos"),
        import("./app/bio/_costura/whatsapp"),
      ]);
    iniciarRelogioDosLembretes(enviarPeloAtendimento);
    // Open Delivery: a fila que aceita os pedidos de aplicativos no PDV.
    const { iniciarRelogioOpenDelivery } =
      await import("./app/api/opendelivery/_costura/relogio");
    iniciarRelogioOpenDelivery();
    const { iniciarRelogioDoInstagram } =
      await import("./modules/links/services/conexoes");
    iniciarRelogioDoInstagram();
  }
  if (
    process.env.NEXT_RUNTIME === "nodejs" &&
    process.env.SAIPOS_SYNC_ENABLED === "true"
  ) {
    const { iniciarRelogioSaipos } =
      await import("./connectors/saipos/sincronizar");
    iniciarRelogioSaipos();
    const [
      { SaiposClient },
      { normalizarVenda },
      { clienteIdentificado },
      { startSaiposCustomerSync },
    ] = await Promise.all([
      import("./connectors/saipos/client"),
      import("./connectors/saipos/normalizar"),
      import("./connectors/saipos/clientes"),
      import("./modules/crm/services/saipos-sync"),
    ]);
    const client = new SaiposClient();
    startSaiposCustomerSync(async (storeId, period) =>
      (await client.salesForCrm(period, storeId)).map((s) => {
        const v = normalizarVenda(s, storeId);
        return {
          externalId: v.vendaExternaId,
          soldAt: v.criadaNoSaiposEm,
          updatedAt: v.alteradaNoSaiposEm,
          shiftDate: v.dataTurno,
          totalCents: v.totalCentavos,
          cancelled: v.cancelada,
          customer: clienteIdentificado(s.customer),
        };
      }),
    );
  }
  if (
    process.env.NEXT_RUNTIME === "nodejs" &&
    process.env.NEXT_PHASE !== "phase-production-build"
  ) {
    // O Duke: o segredo das rotas internas desta subida e o relógio que
    // mantém a sessão do ChatGPT viva. Nenhum dos dois faz inferência.
    const [{ prepararSegredoDeImportacao }, { iniciarRelogioDoDuke }] =
      await Promise.all([
        import("./server/ia/chatgpt-plano/segredo-de-importacao"),
        import("./server/ia/chatgpt-plano/relogio"),
      ]);
    await prepararSegredoDeImportacao();
    iniciarRelogioDoDuke();

    // O trabalhador do Duke: responde às mensagens do dono e entrega as
    // respostas. O conector do WhatsApp chega por aqui, e não pelo App.
    const [
      { iniciarTrabalhadorDoDuke },
      { provedorDoAmbiente, midiaDoAmbiente },
      { ouvidoDoAmbiente },
    ] = await Promise.all([
      import("./app/api/duke/_costura/trabalhador"),
      import("./app/api/duke/_costura/provedor"),
      import("./server/ia/ouvido/gemini"),
    ]);
    // O ouvido usa as chaves do Gemini que o servidor já tem; sem elas, o
    // Duke responde ao áudio com um aviso fixo.
    iniciarTrabalhadorDoDuke({
      provedor: provedorDoAmbiente(),
      midia: midiaDoAmbiente(),
      ouvido: ouvidoDoAmbiente(),
    });
  }
}
