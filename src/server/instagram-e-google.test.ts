import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { ErroGoogle, lerLugar, procurarLugar } from "./google-maps";
import {
  baixarFotoDoInstagram,
  ErroInstagram,
  perfilDoInstagram,
  postsDoInstagram,
  renovarInstagram,
} from "./instagram";

const com = (
  corpo: unknown,
  status = 200,
  ver?: (u: string, i?: RequestInit) => void,
) =>
  (async (u: unknown, i?: RequestInit) => {
    ver?.(String(u), i);
    return Response.json(corpo, { status });
  }) as typeof fetch;
const perfil = {
  user_id: "17841400000000000",
  username: "casa.ficticia",
  followers_count: 10,
  media_count: 2,
};

describe("Instagram", () => {
  it("lê o perfil nas duas formas de resposta", async () => {
    for (const corpo of [perfil, { data: [perfil] }])
      assert.equal(
        (await perfilDoInstagram("c", com(corpo))).usuario,
        "casa.ficticia",
      );
  });
  it("vídeo usa a capa, e post com link de fora é ignorado", async () => {
    const r = await postsDoInstagram(
      "c",
      "1",
      com({
        data: [
          {
            id: "1",
            media_type: "VIDEO",
            media_url: "v",
            thumbnail_url: "capa",
            permalink: "https://www.instagram.com/reel/x/",
          },
          { id: "2", permalink: "https://golpe.example/p/x/" },
        ],
      }),
    );
    assert.deepEqual([r.length, r[0].foto, r[0].curtidas], [1, "capa", null]);
  });
  it("diz se o código foi recusado, sem repetir o que veio no erro", async () => {
    await assert.rejects(
      renovarInstagram("segredo", com({ error: "segredo" }, 400)),
      (e: ErroInstagram) => e.recusado && !e.message.includes("segredo"),
    );
    await assert.rejects(
      renovarInstagram("c", com({}, 500)),
      (e: ErroInstagram) => !e.recusado,
    );
  });
  it("só baixa foto dos servidores da Meta", async () => {
    const nunca = (async () =>
      assert.fail("não deveria buscar")) as unknown as typeof fetch;
    for (const u of [
      undefined,
      "http://x.cdninstagram.com/a.jpg",
      "https://cdninstagram.com.golpe.example/a.jpg",
      "https://127.0.0.1/a.jpg",
    ])
      assert.equal(await baixarFotoDoInstagram(u, nunca), null);
    const r = await baixarFotoDoInstagram(
      "https://scontent.cdninstagram.com/a.jpg",
      (async () =>
        new Response(new Uint8Array([1, 2]))) as unknown as typeof fetch,
    );
    assert.equal(r?.length, 2);
  });
});

describe("Google Maps", () => {
  it("procura o lugar pelo nome, com a chave só no cabeçalho", async () => {
    let url = "";
    const r = await procurarLugar(
      "chave-ficticia",
      "Casa Fictícia",
      com(
        {
          places: [
            { id: "ChIJficticio01", displayName: { text: "Casa Fictícia" } },
          ],
        },
        200,
        (u) => (url = u),
      ),
    );
    assert.equal(r[0].nome, "Casa Fictícia");
    assert.doesNotMatch(url, /chave/);
  });
  it("devolve todas as avaliações, inclusive as ruins", async () => {
    const um = (rating: number) => ({
      rating,
      text: { text: "Ok" },
      authorAttribution: { displayName: "Cliente fictício" },
    });
    const r = await lerLugar(
      "c",
      "ChIJficticio01",
      com({ rating: 4.2, userRatingCount: 9, reviews: [um(5), um(1)] }),
    );
    assert.deepEqual(
      r.avaliacoes.map((a) => a.nota),
      [5, 1],
    );
  });
  it("chave recusada é diferente de fora do ar", async () => {
    await assert.rejects(
      lerLugar("c", "ChIJficticio01", com({}, 403)),
      (e: ErroGoogle) => e.recusado,
    );
    await assert.rejects(lerLugar("c", "../x", com({})), ErroGoogle);
  });
});
