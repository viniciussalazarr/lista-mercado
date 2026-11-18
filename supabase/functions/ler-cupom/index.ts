// =====================================================================
//  Função "ler-cupom" (Supabase Edge Function)
//  Recebe 1 a 4 fotos de um cupom fiscal + o catálogo de itens da casa,
//  pede ao Claude para ler e devolve a compra em JSON.
//
//  Segredo necessário (Supabase → Edge Functions → Secrets):
//    ANTHROPIC_API_KEY = sua chave da API (console.anthropic.com)
//  Opcional:
//    CLAUDE_MODEL      = modelo a usar (padrão: claude-sonnet-5-5)
// =====================================================================
import { createClient } from "npm:@supabase/supabase-js@2";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json" } });

// Limite simples por usuário, para ninguém gastar sua API sem querer
const LIMITE_POR_DIA = 30;

function prompt(catalogo: unknown[]) {
  return `Você está lendo foto(s) de um cupom fiscal brasileiro (NFC-e / DANFE) de supermercado. Se houver mais de uma foto, são partes do mesmo cupom: não repita itens que aparecem em duas fotos.

Extraia a compra e associe cada linha a um item do catálogo da lista de compras da casa.

CATÁLOGO (id, nome, categoria):
${JSON.stringify(catalogo)}

Categorias válidas: horti (hortifruti), merc (mercearia), carnes (carnes e ovos), lat (frios e laticínios), bebidas, padaria, congel (congelados), limp (limpeza), hig (higiene), outros.

Regras:
- Uma entrada por linha de produto do cupom. "qtd" é a quantidade; para produtos vendidos por peso use un:"kg" e qtd em kg (ex. 0.414). Para os demais un:"un".
- "preco" é o preço unitário de tabela (por un ou por kg). "total" é o valor final pago na linha, JÁ descontado. "desconto" é o valor em R$ de desconto daquela linha (linhas "DESCONTO" logo abaixo de um item pertencem a ele), ou 0.
- "itemId": o id do catálogo quando for o mesmo produto em sentido amplo (ex.: "ARROZ TAKUMI CURTO 5KG" → Arroz japonês; "PANO M USO" → Perflex; "REQ FIORE" → Requeijão). Use null se nada do catálogo corresponder.
- Quando itemId for null, preencha "nomeNovo" com um nome curto e genérico em português, com acento e sem marca (ex.: "Melancia", "Extrato de tomate"), e "cat" com a categoria. Quando houver itemId, use a categoria do catálogo.
- "desc" é a descrição exatamente como impressa no cupom.
- "loja": nome popular do mercado se reconhecível (senão o nome do emitente, resumido); "unidade": bairro · cidade do endereço.
- "data": data e hora de emissão em ISO 8601 com fuso -03:00, ex. "2026-11-16T14:33:19-03:00".
- "total": valor total pago; "desconto": soma dos descontos (0 se não houver); "pagamento": forma de pagamento resumida.
- Se algum valor estiver ilegível, faça a melhor leitura possível e inclua o produto em "duvidas".
- Se a imagem não for um cupom fiscal, responda {"itens":[],"erro":"não é um cupom"}.

Responda somente com JSON, sem texto antes ou depois, neste formato:
{"loja":"","unidade":"","data":"","total":0,"desconto":0,"pagamento":"","itens":[{"desc":"","itemId":null,"nomeNovo":"","cat":"merc","qtd":1,"un":"un","preco":0,"desconto":0,"total":0}],"duvidas":[]}`;
}

function extrairJSON(texto: string) {
  try { return JSON.parse(texto); } catch (_) { /* segue */ }
  const fence = texto.match(/```(?:json)?\s*([\s\S]*?)```/);
  if (fence) { try { return JSON.parse(fence[1]); } catch (_) { /* segue */ } }
  const a = texto.indexOf("{"), b = texto.lastIndexOf("}");
  if (a >= 0 && b > a) return JSON.parse(texto.slice(a, b + 1));
  throw new Error("Resposta sem JSON");
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ erro: "Use POST" }, 405);

  const apiKey = Deno.env.get("ANTHROPIC_API_KEY");
  if (!apiKey) return json({ erro: "Falta configurar a chave ANTHROPIC_API_KEY nos Secrets da função." }, 500);

  // Só usuários logados: identifica quem está pedindo pelo token do login
  const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  // chave de servidor: a nova (SUPABASE_SECRET_KEYS) ou a antiga (service_role)
  let chaveServidor = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  try {
    const novas = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") ?? "{}");
    chaveServidor = novas.default ?? Object.values(novas)[0] ?? chaveServidor;
  } catch (_) { /* usa a antiga */ }
  if (!chaveServidor) return json({ erro: "Configuração do servidor incompleta." }, 500);
  const admin = createClient(Deno.env.get("SUPABASE_URL")!, chaveServidor as string, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: { user } } = await admin.auth.getUser(token);
  if (!user) return json({ erro: "Faça login para ler cupons." }, 401);

  // limite diário por usuário (tabela "leituras", que só esta função acessa)
  const desde = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
  const { count } = await admin.from("leituras").select("id", { count: "exact", head: true })
    .eq("user_id", user.id).gte("ts", desde);
  if ((count ?? 0) >= LIMITE_POR_DIA) return json({ erro: `Limite de ${LIMITE_POR_DIA} leituras de cupom por dia atingido. Tente amanhã.` }, 429);
  await admin.from("leituras").insert({ user_id: user.id });

  let body: { imagens?: { tipo: string; dados: string }[]; catalogo?: unknown[] };
  try { body = await req.json(); } catch (_) { return json({ erro: "Pedido inválido." }, 400); }
  const imagens = (body.imagens ?? []).slice(0, 4);
  if (!imagens.length) return json({ erro: "Envie ao menos uma foto." }, 400);
  const tiposOk = ["image/jpeg", "image/png", "image/webp", "image/gif"];
  for (const im of imagens) {
    if (!tiposOk.includes(im.tipo) || typeof im.dados !== "string" || im.dados.length > 7_000_000)
      return json({ erro: "Foto inválida ou grande demais." }, 400);
  }
  const catalogo = (body.catalogo ?? []).slice(0, 1500);

  const content = [
    ...imagens.map((im) => ({ type: "image", source: { type: "base64", media_type: im.tipo, data: im.dados } })),
    { type: "text", text: prompt(catalogo) },
  ];

  const r = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "x-api-key": apiKey, "anthropic-version": "2023-06-01", "content-type": "application/json" },
    body: JSON.stringify({
      model: Deno.env.get("CLAUDE_MODEL") || "claude-sonnet-5-5",
      max_tokens: 8000,
      messages: [{ role: "user", content }],
    }),
  });
  if (!r.ok) {
    const t = await r.text();
    console.error("Anthropic", r.status, t);
    if (r.status === 401) return json({ erro: "Chave da API do Claude inválida (ANTHROPIC_API_KEY)." }, 500);
    if (r.status === 429) return json({ erro: "Muitas leituras ao mesmo tempo. Tente de novo em um minuto." }, 429);
    return json({ erro: "O serviço de leitura falhou. Tente de novo." }, 502);
  }
  const out = await r.json();
  const texto = (out.content ?? []).filter((c: { type: string }) => c.type === "text").map((c: { text: string }) => c.text).join("");
  try {
    const dados = extrairJSON(texto);
    if (dados.erro && (!dados.itens || !dados.itens.length)) return json({ erro: "Não reconheci um cupom fiscal nessa foto." }, 422);
    return json(dados);
  } catch (_) {
    return json({ erro: "Não consegui ler o cupom nessa foto. Tente uma foto mais nítida." }, 422);
  }
});
