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

  // Sugestões mostradas quando a lista está vazia (e no menu ⋯ → Sugestões).
  // Toda lista nova começa ZERADA; a pessoa escolhe quais sugestões quer.
  SUGESTOES: [
    "Arroz", "Feijão", "Macarrão", "Café", "Açúcar", "Sal", "Óleo", "Azeite", "Farinha de trigo",
    "Molho de tomate", "Biscoito", "Aveia",
    "Tomate", "Cebola", "Alho", "Batata", "Cenoura", "Alface", "Limão", "Banana", "Maçã", "Mamão",
    "Ovo", "Frango", "Carne moída", "Linguiça",
    "Leite", "Manteiga", "Queijo", "Requeijão", "Presunto", "Iogurte",
    "Pão", "Água", "Suco",
    "Detergente", "Sabão em pó", "Amaciante", "Esponja", "Água sanitária", "Desinfetante", "Papel toalha", "Saco de lixo",
    "Papel higiênico", "Sabonete", "Pasta de dente", "Shampoo", "Desodorante"
  ]
};
