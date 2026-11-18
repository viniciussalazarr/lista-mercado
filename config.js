// =====================================================================
//  Configuração do app — preencha com os dados do SEU projeto Supabase
//  (Supabase → Project Settings → API). Veja o LEIA-ME.md, passo 3.
//  Estes dois valores são públicos por natureza: a segurança dos dados
//  vem das regras do banco (schema.sql), não de esconder esta chave.
// =====================================================================
window.APP_CONFIG = {
  SUPABASE_URL: "https://ddnmpdjzathplowlnfzf.supabase.co",
  SUPABASE_KEY: "sb_publishable_6jUWrZnMRkKi8zGgnHukxQ_2j2Y8t4c",

  // Nome que aparece no topo do app e na tela de login
  NOME_APP: "OtaMarket",
  AUTOR: "Vinicius Salazar",

  // Itens sugeridos quando alguém cria uma casa nova (pode editar à vontade).
  // Entram todos desmarcados; a pessoa marca o que falta.
  ITENS_INICIAIS: [
    "Ovo", "Cebola", "Alho", "Tomate", "Batata", "Cenoura", "Alface", "Limão", "Banana",
    "Arroz", "Feijão", "Macarrão", "Café", "Açúcar", "Sal", "Óleo", "Azeite", "Farinha",
    "Leite", "Manteiga", "Queijo", "Requeijão", "Pão",
    "Frango", "Carne moída",
    "Detergente", "Sabão em pó", "Amaciante", "Esponja", "Papel toalha",
    "Papel higiênico", "Sabonete", "Pasta de dente", "Shampoo"
  ]
};
