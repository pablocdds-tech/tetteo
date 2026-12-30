import { normalizarEntrega } from "../../schemas/normalizar-entrega";
import styles from "./cardapio-online.module.css";

type Forma = "rodela" | "lasca" | "folha" | "gota";
/** A ordem importa: "frango com catupiry" é frango, não queijo. */
const FAMILIAS: [RegExp, string, Forma][] = [
  [/chocolate|brigadeiro|nutella|avela/, styles.chocolate, "gota"],
  [/banana|romeu|goiaba|doce de leite|canela|morango/, styles.doce, "lasca"],
  [/calabres|pepperoni|paio|linguica/, styles.calabresa, "rodela"],
  [/carne|nordestin|charque|sertanej|file|costela/, styles.carne, "lasca"],
  [/frango|camarao|atum/, styles.frango, "gota"],
  [/portugues|presunto|bacon|lombo|peito/, styles.presunto, "lasca"],
  [/marguerit|marguer|rucula|manjeric|brocol|vegeta/, styles.verde, "folha"],
  [/tomate|napolit|caprese/, styles.tomate, "rodela"],
  [/cheddar/, styles.cheddar, "gota"],
  [/queijo|mu[sz]+arela|catupiry|gorgonzola|parmes/, styles.queijos, "gota"],
];
function familia(nome: string) {
  const n = normalizarEntrega(nome);
  const achada = FAMILIAS.find(([r]) => r.test(n));
  return achada
    ? { classe: achada[1], forma: achada[2] }
    : { classe: styles.outro, forma: "lasca" as Forma };
}
const ponto = (angulo: number, raio: number) => {
  const a = (angulo * Math.PI) / 180;
  return [
    (100 + raio * Math.cos(a)).toFixed(1),
    (100 + raio * Math.sin(a)).toFixed(1),
  ];
};
/** Espiral de girassol: espalha a cobertura sem sorteio e sem sobrepor. */
const COBERTURA = Array.from({ length: 22 }, (_, i) => ({
  angulo: (i * 137.508) % 360,
  raio: 8 + 60 * Math.sqrt((i + 0.5) / 22),
}));

function Pedaco({
  forma,
  angulo,
  raio,
}: {
  forma: Forma;
  angulo: number;
  raio: number;
}) {
  const [x, y] = ponto(angulo, raio);
  const giro = `rotate(${Math.round(angulo * 3) % 180} ${x} ${y})`;
  if (forma === "rodela") return <circle cx={x} cy={y} r="7.5" />;
  if (forma === "gota")
    return <ellipse cx={x} cy={y} rx="7" ry="5" transform={giro} />;
  return (
    <ellipse
      cx={x}
      cy={y}
      rx={forma === "folha" ? 8 : 7.5}
      ry={forma === "folha" ? 3.6 : 2.4}
      transform={giro}
    />
  );
}

/** A pizza que se monta enquanto o cliente escolhe: um setor por sabor. */
export function PizzaMontada({
  sabores,
  borda,
  fatias = 8,
}: {
  sabores: string[];
  borda?: string;
  fatias?: number;
}) {
  const abertura = 360 / (sabores.length || 1);
  return (
    <svg
      viewBox="0 0 200 200"
      className={styles.pizza}
      role="img"
      aria-label={
        sabores.length
          ? `Pizza de ${sabores.join(" e ")}${borda ? `, borda de ${borda}` : ""}`
          : "Massa esperando os sabores"
      }
    >
      <circle className={styles.crosta} cx="100" cy="100" r="96" />
      {borda ? (
        <g className={familia(borda).classe}>
          <circle className={styles.recheioDaBorda} cx="100" cy="100" r="88" />
        </g>
      ) : null}
      <circle
        className={sabores.length ? styles.molho : styles.massa}
        cx="100"
        cy="100"
        r="82"
      />
      {sabores.map((sabor, i) => {
        const { classe, forma } = familia(sabor);
        // O primeiro sabor fica à esquerda, o segundo à direita.
        const inicio = 90 + i * abertura;
        const [x1, y1] = ponto(inicio, 78);
        const [x2, y2] = ponto(inicio + abertura, 78);
        const inteira = sabores.length === 1;
        return (
          <g key={`${i}-${sabor}`} className={`${styles.fatia} ${classe}`}>
            {inteira ? (
              <circle className={styles.queijo} cx="100" cy="100" r="78" />
            ) : (
              <path
                className={styles.queijo}
                d={`M100 100L${x1} ${y1}A78 78 0 0 1 ${x2} ${y2}Z`}
              />
            )}
            <g className={styles.cobertura}>
              {COBERTURA.filter(({ angulo, raio }) => {
                if (inteira) return true;
                const dentro = (((angulo - inicio) % 360) + 360) % 360;
                // Longe do corte, para um sabor não invadir o outro.
                const folga = (9 / raio) * 57.3;
                return dentro > folga && dentro < abertura - folga;
              }).map((c) => (
                <Pedaco key={c.angulo} forma={forma} {...c} />
              ))}
            </g>
          </g>
        );
      })}
      {Array.from({ length: fatias }, (_, i) => {
        const [x, y] = ponto(90 + (i * 360) / fatias, 82);
        return (
          <line
            key={i}
            className={styles.corte}
            x1="100"
            y1="100"
            x2={x}
            y2={y}
          />
        );
      })}
    </svg>
  );
}
