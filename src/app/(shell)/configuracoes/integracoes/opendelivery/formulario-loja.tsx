"use client";

import { useState } from "react";
import {
  CATEGORIAS_LOJA_OD,
  UFS,
  type DadosLojaOd,
} from "@/connectors/opendelivery/loja";
import { Botao } from "@/design-system/botao";
import { Campo } from "@/design-system/campo";
import { salvarLojaAcao } from "./acoes";
import { Mensagens, useEnvio } from "./envio";
import { CATEGORIAS } from "./textos";

const LIMITE_DE_CATEGORIAS = 5;
const caixa =
  "bg-surface text-ink border-line-2 hover:border-ink-3 focus:border-accent w-full rounded-md border px-3 text-base focus:shadow-[0_0_0_3px_var(--accent-sub)] focus:outline-none";
const ordenadas = [...CATEGORIAS_LOJA_OD].sort((a, b) =>
  CATEGORIAS[a].localeCompare(CATEGORIAS[b], "pt-BR"),
);

/** O que o padrão pede da loja e o Tetteo não guarda em outro lugar. */
export function FormularioLojaOd({ dados }: { dados: DadosLojaOd | null }) {
  const { estado, ocupado, enviar } = useEnvio();
  const [marcadas, setMarcadas] = useState<string[]>(dados?.categorias ?? []);
  const e = dados?.endereco;
  return (
    <form onSubmit={enviar(salvarLojaAcao)} className="space-y-5">
      <div className="grid gap-4 sm:grid-cols-2">
        <Campo
          rotulo="Razão social"
          name="razaoSocial"
          defaultValue={dados?.razaoSocial}
          required
          maxLength={500}
          ajuda="O nome da empresa, como está no CNPJ."
        />
        <Campo
          rotulo="Telefone comercial"
          name="telefoneComercial"
          type="tel"
          inputMode="tel"
          defaultValue={dados?.telefoneComercial}
          required
          maxLength={20}
          ajuda="Só números, com DDD. Ex.: 84999990000."
        />
      </div>
      <div className="flex flex-col gap-1.5">
        <label
          htmlFor="od-descricao"
          className="text-ink-2 text-sm font-semibold"
        >
          Descrição da loja
        </label>
        <textarea
          id="od-descricao"
          name="descricao"
          defaultValue={dados?.descricao}
          required
          maxLength={1000}
          rows={3}
          className={`${caixa} py-2`}
          aria-describedby="od-descricao-ajuda"
        />
        <span id="od-descricao-ajuda" className="text-ink-3 text-sm">
          Uma ou duas frases que o cliente lê no aplicativo.
        </span>
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="sm:col-span-2">
          <Campo
            rotulo="E-mails"
            name="emails"
            defaultValue={dados?.emails.join(", ")}
            required
            maxLength={1000}
            ajuda="Até cinco, separados por vírgula."
          />
        </div>
        <Campo
          rotulo="Tempo médio de preparo"
          name="tempoMedioPreparo"
          type="number"
          inputMode="numeric"
          min={1}
          max={600}
          step={1}
          defaultValue={dados?.tempoMedioPreparoMinutos}
          required
          ajuda="Em minutos."
        />
      </div>
      <Campo
        rotulo="Valor médio de um pedido (opcional)"
        name="ticketMedio"
        inputMode="decimal"
        defaultValue={
          dados?.ticketMedioCentavos === undefined
            ? ""
            : (dados.ticketMedioCentavos / 100).toFixed(2).replace(".", ",")
        }
        maxLength={12}
        className="sm:max-w-xs"
        ajuda="Em reais. Ex.: 85,00."
      />

      <fieldset className="space-y-2">
        <legend className="text-ink-2 text-sm font-semibold">
          Tipo de loja
        </legend>
        <p className="text-ink-3 text-sm">
          Marque de uma a cinco opções. {marcadas.length} de{" "}
          {LIMITE_DE_CATEGORIAS} marcadas.
        </p>
        <div className="grid grid-cols-2 gap-x-4 gap-y-1 sm:grid-cols-3 lg:grid-cols-4">
          {ordenadas.map((categoria) => {
            const marcada = marcadas.includes(categoria);
            return (
              <label
                key={categoria}
                className="flex min-h-9 cursor-pointer items-center gap-2 text-sm"
              >
                <input
                  type="checkbox"
                  name="categorias"
                  value={categoria}
                  checked={marcada}
                  disabled={!marcada && marcadas.length >= LIMITE_DE_CATEGORIAS}
                  onChange={(evento) =>
                    setMarcadas((atuais) =>
                      evento.target.checked
                        ? [...atuais, categoria]
                        : atuais.filter((c) => c !== categoria),
                    )
                  }
                  className="accent-accent size-4 flex-none"
                />
                {CATEGORIAS[categoria]}
              </label>
            );
          })}
        </div>
      </fieldset>

      <fieldset className="space-y-4">
        <legend className="text-ink-2 text-sm font-semibold">
          Endereço da loja
        </legend>
        <div className="grid gap-4 sm:grid-cols-4">
          <div className="sm:col-span-3">
            <Campo
              rotulo="Rua"
              name="logradouro"
              defaultValue={e?.logradouro}
              required
              maxLength={200}
            />
          </div>
          <Campo
            rotulo="Número"
            name="numero"
            defaultValue={e?.numero}
            required
            maxLength={20}
          />
          <div className="sm:col-span-2">
            <Campo
              rotulo="Complemento (opcional)"
              name="complemento"
              defaultValue={e?.complemento}
              maxLength={100}
            />
          </div>
          <div className="sm:col-span-2">
            <Campo
              rotulo="Bairro"
              name="bairro"
              defaultValue={e?.bairro}
              required
              maxLength={100}
            />
          </div>
          <div className="sm:col-span-2">
            <Campo
              rotulo="Cidade"
              name="cidade"
              defaultValue={e?.cidade}
              required
              maxLength={100}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="od-uf" className="text-ink-2 text-sm font-semibold">
              Estado
            </label>
            <select
              id="od-uf"
              name="uf"
              defaultValue={e?.uf ?? ""}
              required
              className={`${caixa} h-10`}
            >
              <option value="" disabled>
                Escolha
              </option>
              {UFS.map((uf) => (
                <option key={uf} value={uf}>
                  {uf}
                </option>
              ))}
            </select>
          </div>
          <Campo
            rotulo="CEP"
            name="cep"
            inputMode="numeric"
            defaultValue={e?.cep}
            required
            maxLength={9}
          />
          <div className="sm:col-span-2">
            <Campo
              rotulo="Latitude"
              name="latitude"
              inputMode="decimal"
              defaultValue={e?.latitude}
              required
              maxLength={24}
              placeholder="-5,187654"
            />
          </div>
          <div className="sm:col-span-2">
            <Campo
              rotulo="Longitude"
              name="longitude"
              inputMode="decimal"
              defaultValue={e?.longitude}
              required
              maxLength={24}
              placeholder="-37,344321"
            />
          </div>
        </div>
        <p className="text-ink-3 text-sm">
          Para achar a latitude e a longitude: abra o Google Maps, toque e
          segure em cima da loja e copie os dois números que aparecem, nessa
          ordem.
        </p>
      </fieldset>

      <Mensagens estado={estado} />
      <Botao type="submit" carregando={ocupado}>
        Salvar dados da loja
      </Botao>
    </form>
  );
}
