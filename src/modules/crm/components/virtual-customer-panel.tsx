"use client";

import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import type {
  ClienteAtendimento,
  EnderecoAtendimento,
  EnderecoClienteAtendimento,
} from "../atendimento-types";
import { api } from "../client/api";
import type { VirtualCustomerRecord } from "../virtual-types";
import VirtualCustomerBinding from "./virtual-customer-binding";
import styles from "./virtual.module.css";
import panel from "./virtual-customer-panel.module.css";

/** A janela de endereços é do PDV; quem junta os dois Apps é a rota. */
export type RenderAddresses = (input: {
  storeId: string;
  customer: ClienteAtendimento;
  editable: boolean;
  suggestion: EnderecoAtendimento | null;
  onClose: () => void;
}) => ReactNode;

const STATUS: Record<string, { label: string; tone: "open" | "bad" | "done" }> =
  {
    AGENDADO: { label: "Agendado", tone: "open" },
    COZINHA: { label: "Na cozinha", tone: "open" },
    AGUARDANDO_COLETA: { label: "Pronto", tone: "open" },
    SAIU_ENTREGA: { label: "Saiu para entrega", tone: "open" },
    ENTREGUE: { label: "Entregue", tone: "done" },
    CONCLUIDA: { label: "Concluído", tone: "done" },
    CANCELADO: { label: "Cancelado", tone: "bad" },
  };
const MODE: Record<string, string> = {
  ENTREGA: "Entrega",
  RETIRADA: "Retirada",
  BALCAO: "Balcão",
};
const statusOf = (value: string) =>
  STATUS[value] ?? { label: value, tone: "done" as const };
const money = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
});
const dateTime = new Intl.DateTimeFormat("pt-BR", {
  dateStyle: "short",
  timeStyle: "short",
  timeZone: "America/Sao_Paulo",
});
const day = new Intl.DateTimeFormat("pt-BR", {
  dateStyle: "short",
  timeZone: "America/Sao_Paulo",
});
function phoneText(value: string) {
  const local = /^\+?55(\d{2})(\d{4,5})(\d{4})$/.exec(value);
  return local ? `(${local[1]}) ${local[2]}-${local[3]}` : value;
}
const errorText = (error: unknown) =>
  error instanceof Error
    ? error.message
    : "Não foi possível consultar o cadastro.";

export default function VirtualCustomerPanel({
  storeId,
  conversationId,
  version,
  editable,
  manager,
  onBound,
  renderAddresses,
  onOrder,
  refresh = 0,
}: {
  storeId: string;
  conversationId: string;
  version: number;
  editable: boolean;
  manager: boolean;
  onBound: () => void;
  renderAddresses?: RenderAddresses;
  /** Abre o pedido ao lado da conversa, já com este cliente. */
  onOrder?: (customer: { id: string; name: string }) => void;
  /** Muda quando um pedido termina, para ele aparecer aqui na hora. */
  refresh?: number;
}) {
  const [record, setRecord] = useState<VirtualCustomerRecord | null>(null);
  const [chosen, setChosen] = useState("");
  const [revision, setRevision] = useState(0);
  const [loadError, setLoadError] = useState("");
  const [editing, setEditing] = useState(false);
  const reload = useCallback(() => setRevision((value) => value + 1), []);

  // O pedido muda de etapa enquanto a pessoa conversa. Um minuto basta e evita
  // repetir a consulta de pedidos junto da atualização das mensagens.
  useEffect(() => {
    const timer = setInterval(() => {
      if (!document.hidden) reload();
    }, 60_000);
    return () => clearInterval(timer);
  }, [reload]);
  useEffect(() => {
    let alive = true;
    const query = new URLSearchParams({ storeId });
    if (chosen) query.set("contactId", chosen);
    void api
      .get<VirtualCustomerRecord>(
        `/api/crm/virtual/${encodeURIComponent(conversationId)}/customer?${query}`,
      )
      .then((data) => {
        if (!alive) return;
        setRecord(data);
        setLoadError("");
      })
      .catch((failure) => {
        if (alive) setLoadError(errorText(failure));
      });
    return () => {
      alive = false;
    };
  }, [storeId, conversationId, chosen, revision, refresh]);

  const customer = record?.customer ?? null;
  return (
    <>
      <section aria-busy={!record && !loadError}>
        <h3>Cadastro do cliente</h3>
        {loadError && (
          <div className={panel.failure} role="alert">
            <p>
              {loadError}
              {record && " Os dados abaixo podem estar desatualizados."}
            </p>
            <button type="button" className="btn" onClick={reload}>
              Tentar de novo
            </button>
          </div>
        )}
        {!record && !loadError && (
          <p className={styles.muted} role="status">
            Procurando pelo telefone…
          </p>
        )}
        {record && customer && (
          <>
            <Customer
              customer={customer}
              record={record}
              editable={editable}
              onAddresses={renderAddresses ? () => setEditing(true) : undefined}
              onOrder={
                onOrder &&
                (() => onOrder({ id: customer.id, name: customer.nome }))
              }
            />
            {record.candidates.length > 1 && (
              <button
                type="button"
                className={panel.link}
                onClick={() => setChosen("")}
              >
                Escolher outro cadastro
              </button>
            )}
            {manager && record.situation === "PHONE" && (
              <ConfirmCustomer
                key={customer.id}
                storeId={storeId}
                conversationId={conversationId}
                contactId={customer.id}
                version={version}
                onConfirmed={() => {
                  onBound();
                  reload();
                }}
              />
            )}
          </>
        )}
        {record?.situation === "AMBIGUOUS" && (
          <div className={panel.choices}>
            <p>
              {record.candidates.length} cadastros usam este telefone. Escolha o
              deste cliente.
            </p>
            {record.candidates.map((candidate) => (
              <button
                type="button"
                className="btn"
                key={candidate.id}
                onClick={() => setChosen(candidate.id)}
              >
                {candidate.nome}
              </button>
            ))}
          </div>
        )}
        {record?.situation === "NONE" && (
          <NewCustomer
            record={record}
            storeId={storeId}
            editable={editable}
            onSaved={reload}
          />
        )}
        {manager &&
          record &&
          record.situation !== "LINKED" &&
          record.phoneKind !== "DEMO" && (
            <VirtualCustomerBinding
              conversationId={conversationId}
              version={version}
              onBound={() => {
                onBound();
                reload();
              }}
            />
          )}
      </section>
      {record && <Orders record={record} />}
      {editing &&
        customer &&
        renderAddresses?.({
          storeId,
          customer,
          editable,
          suggestion: record?.suggestion.address ?? null,
          onClose: () => {
            setEditing(false);
            reload();
          },
        })}
    </>
  );
}

function Customer({
  customer,
  record,
  editable,
  onAddresses,
  onOrder,
}: {
  customer: ClienteAtendimento;
  record: VirtualCustomerRecord;
  editable: boolean;
  onAddresses?: () => void;
  onOrder?: () => void;
}) {
  const [main, ...others] = record.addresses;
  const { purchases } = record;
  return (
    <>
      <span
        className={`${styles.badge} ${record.situation === "LINKED" ? styles.success : ""}`}
      >
        {record.situation === "LINKED"
          ? "Vínculo confirmado"
          : "Encontrado pelo telefone"}
      </span>
      <div>
        <strong className={panel.name}>{customer.nome}</strong>
        <p>
          {customer.telefone
            ? phoneText(customer.telefone)
            : "Telefone não informado no cadastro"}
        </p>
      </div>
      {main ? (
        <Address address={main} others={others.length} />
      ) : (
        <p className={styles.muted}>
          Nenhum endereço salvo.
          {editable &&
            record.suggestion.address &&
            " O da última entrega já vem preenchido para você conferir."}
        </p>
      )}
      {onAddresses && (main || editable) && (
        <button type="button" className="btn" onClick={onAddresses}>
          {!editable
            ? "Ver endereços"
            : main
              ? "Ver e editar endereços"
              : "Cadastrar endereço"}
        </button>
      )}
      {onOrder && (
        <button
          type="button"
          className="btn btn-primary"
          data-order-button
          onClick={onOrder}
        >
          Lançar pedido
        </button>
      )}
      {purchases && purchases.count > 0 && (
        <p className={styles.muted}>
          {purchases.count === 1
            ? "1 compra no histórico importado"
            : `${purchases.count} compras no histórico importado`}
          {purchases.lastAt &&
            `, última em ${day.format(new Date(purchases.lastAt))}`}
          .
        </p>
      )}
    </>
  );
}

function Address({
  address,
  others,
}: {
  address: EnderecoClienteAtendimento;
  others: number;
}) {
  const e = address.endereco;
  return (
    <address className={panel.address}>
      <strong>{address.rotulo}</strong>
      <br />
      {e.logradouro}, {e.numero}
      {e.complemento && ` · ${e.complemento}`}
      <br />
      {e.bairro} · {e.cidade}/{e.uf}
      {e.referencia && (
        <>
          <br />
          Referência: {e.referencia}
        </>
      )}
      {others > 0 && (
        <span className={styles.metadata}>
          {others === 1
            ? "Mais 1 endereço salvo"
            : `Mais ${others} endereços salvos`}
        </span>
      )}
    </address>
  );
}

function ConfirmCustomer({
  storeId,
  conversationId,
  contactId,
  version,
  onConfirmed,
}: {
  storeId: string;
  conversationId: string;
  contactId: string;
  version: number;
  onConfirmed: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  // Mesma versão, mesma tentativa: repetir o clique não cria outro vínculo.
  const request = useRef({ version: 0, id: "" });
  async function confirm() {
    if (busy) return;
    setBusy(true);
    setError("");
    if (request.current.version !== version)
      request.current = { version, id: crypto.randomUUID() };
    try {
      await api.post("/api/crm/virtual/bind-customer", {
        storeId,
        conversationId,
        contactId,
        version,
        requestId: request.current.id,
        confirmedVerified: true,
      });
      onConfirmed();
    } catch (failure) {
      setError(errorText(failure));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className={panel.confirm}>
      <p className={styles.muted}>
        A IA só reconhece este cliente depois que um gestor confirma.
      </p>
      <button
        type="button"
        className="btn"
        disabled={busy}
        onClick={() => void confirm()}
      >
        {busy ? "Confirmando…" : "Confirmar que é este cliente"}
      </button>
      {error && (
        <p className={panel.error} role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

function NewCustomer({
  record,
  storeId,
  editable,
  onSaved,
}: {
  record: VirtualCustomerRecord;
  storeId: string;
  editable: boolean;
  onSaved: () => void;
}) {
  const id = useId();
  const [name, setName] = useState(record.suggestion.name);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const request = useRef({ name: "", id: "" });
  if (record.phoneKind === "DEMO")
    return (
      <p className={styles.muted}>
        Conversa de demonstração, sem telefone para cadastrar.
      </p>
    );
  if (record.phoneKind === "FOREIGN")
    return (
      <p className={styles.muted}>
        {record.phone} não é um telefone brasileiro. O cadastro do Tetteo ainda
        não aceita números de fora do Brasil.
      </p>
    );
  if (!editable)
    return (
      <p className={styles.muted}>
        Nenhum cadastro com o telefone {phoneText(record.phone ?? "")}. Peça a
        alguém com permissão de editar clientes para cadastrar.
      </p>
    );
  async function save(event: FormEvent) {
    event.preventDefault();
    const typed = name.trim();
    if (busy || typed.length < 2) return;
    setBusy(true);
    setError("");
    if (request.current.name !== typed)
      request.current = { name: typed, id: crypto.randomUUID() };
    try {
      await api.post(
        `/api/crm/virtual/${encodeURIComponent(record.conversationId)}/customer`,
        { storeId, requestId: request.current.id, name: typed },
      );
      onSaved();
    } catch (failure) {
      setError(errorText(failure));
      setBusy(false);
    }
  }
  return (
    <form className={panel.form} onSubmit={(event) => void save(event)}>
      <p>
        Nenhum cadastro com o telefone{" "}
        <strong className={panel.phone}>{phoneText(record.phone ?? "")}</strong>
        .
      </p>
      <label htmlFor={id}>Nome do cliente</label>
      <input
        id={id}
        value={name}
        onChange={(event) => setName(event.target.value)}
        required
        minLength={2}
        maxLength={160}
        autoComplete="off"
        disabled={busy}
      />
      <button
        className="btn btn-primary"
        disabled={busy || name.trim().length < 2}
      >
        {busy ? "Cadastrando…" : "Cadastrar cliente"}
      </button>
      {error && (
        <p className={panel.error} role="alert">
          {error}
        </p>
      )}
    </form>
  );
}

function Orders({ record }: { record: VirtualCustomerRecord }) {
  const open = record.orders.filter((o) => statusOf(o.status).tone === "open");
  const past = record.orders.filter((o) => statusOf(o.status).tone !== "open");
  return (
    <section>
      <h3>Pedidos</h3>
      {!record.ordersAccess && (
        <p className={styles.muted}>
          Pedidos do PDV e do Cardápio Web aparecem para quem tem acesso ao PDV.
        </p>
      )}
      {record.orders.length > 0 ? (
        <ul className={panel.orders}>
          {[...open, ...past].map((order) => (
            <Order key={`${order.origin}:${order.id}`} order={order} />
          ))}
        </ul>
      ) : (
        record.ordersAccess && (
          <p className={styles.muted}>
            Nenhum pedido deste cliente nos últimos 6 meses.
          </p>
        )
      )}
    </section>
  );
}

function Order({ order }: { order: VirtualCustomerRecord["orders"][number] }) {
  const status = statusOf(order.status);
  return (
    <li data-tone={status.tone}>
      <div className={panel.orderTitle}>
        <strong>{status.label}</strong>
        <span>{money.format(order.totalCents / 100)}</span>
      </div>
      {order.items.length > 0 && (
        <p>
          {order.items
            .slice(0, 4)
            .map((item) => `${item.quantity}× ${item.name}`)
            .join(", ")}
          {order.items.length > 4 && ` e mais ${order.items.length - 4}`}
        </p>
      )}
      <span className={styles.metadata}>
        {[
          dateTime.format(new Date(order.createdAt)),
          order.mode && (MODE[order.mode] ?? order.mode),
          `${order.origin} nº ${order.number}`,
        ]
          .filter(Boolean)
          .join(" · ")}
      </span>
    </li>
  );
}
