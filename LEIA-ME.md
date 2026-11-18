# 🛒 OtaMarket — lista de mercado com cadastro

Desenvolvido por **Vinicius Salazar**.

App para celular (instala na tela inicial, como um app), com:

- **Cadastro e login** por e-mail e senha, com recuperação de senha
- **Listas compartilhadas**: cada pessoa cria a sua lista ou entra na da família por **código / link de convite**, e todos veem as mudanças **na hora**
- Abas **Em casa** (o que falta), **Mercado** (o que já pegou) e **Preços** (últimos preços, compras e relatório do mês)
- **Lançar cupom fiscal por foto**: o Claude lê o cupom e preenche os preços
- **Histórico** de quem mexeu e quem abriu (só o dono da lista vê)

Você vai precisar de **um computador** para a configuração (cerca de 30–40 minutos, uma vez só).
Tudo pode começar **no plano grátis**; só a leitura de cupom tem custo por uso (passo 5).

---

## O que tem nesta pasta

| Arquivo | Para que serve |
|---|---|
| `index.html`, `app.js`, `styles.css` | O app em si |
| `config.js` | **Onde você cola os dados do seu Supabase** (passo 3) |
| `manifest.webmanifest`, `sw.js`, `icons/` | Fazem o app ser instalável no celular |
| `supabase/schema.sql` | Cria o banco de dados e as regras de segurança (passo 2) |
| `supabase/functions/ler-cupom/index.ts` | Função que lê o cupom com o Claude (passo 5) |

---

## Passo 1 — Criar o projeto no Supabase (banco de dados + login)

1. Acesse **supabase.com** e crie uma conta (pode entrar com o GitHub ou e-mail).
2. Clique em **New project**.
   - **Name**: `lista-mercado`
   - **Database Password**: crie uma senha forte e **guarde** (você quase não vai usar, mas não perca).
   - **Region**: escolha **South America (São Paulo)**.
3. Clique em **Create new project** e espere uns 2 minutos até ficar pronto.

## Passo 2 — Criar o banco de dados

1. No menu da esquerda, abra **SQL Editor** → **New query**.
2. Abra o arquivo `supabase/schema.sql` desta pasta, **copie tudo** e cole no editor.
3. Clique em **Run**. Deve aparecer “Success. No rows returned”.

Isso cria as tabelas e as **regras de segurança**: cada pessoa só enxerga as listas de que participa, e ninguém consegue se dar permissão de dono.

## Passo 3 — Ligar o app ao seu projeto

1. No Supabase, abra **Project Settings** (engrenagem) → **API Keys** (ou **Data API**).
2. Copie:
   - a **Project URL** (algo como `https://abcdefgh.supabase.co`)
   - a **publishable key** (começa com `sb_publishable_…`). Se o seu painel mostrar a aba “Legacy”, a **anon key** também serve.
   - ⚠️ **Nunca** use a `secret` / `service_role` key no app.
3. Abra o arquivo `config.js` num editor de texto (Bloco de Notas, TextEdit…) e troque:
   ```js
   SUPABASE_URL: "https://abcdefgh.supabase.co",
   SUPABASE_KEY: "sb_publishable_...",
   ```
4. Salve. Aqui você também pode mudar o `NOME_APP` e a lista de `SUGESTOES` (toda lista nova começa vazia; as sugestões aparecem para a pessoa escolher).

## Passo 4 — Colocar o app no ar (endereço público)

O jeito mais simples é o **Netlify Drop** (grátis):

1. Acesse **app.netlify.com/drop** e crie uma conta.
2. **Arraste a pasta inteira do app** para a página (pode deixar a pasta `supabase` de fora, ela não é usada pelo site).
3. Em segundos aparece um endereço tipo `https://nome-aleatorio.netlify.app`.
4. Em **Site configuration → Change site name** você troca para algo como `https://listademercado-vini.netlify.app`.

> Alternativas: Vercel, Cloudflare Pages ou GitHub Pages também funcionam (é um site estático, sem build).
> Quer um domínio próprio (ex.: `mercado.seusite.com.br`)? Dá para ligar depois no Netlify.

Agora **avise o Supabase qual é o endereço do app** (senão os links de confirmação de e-mail não funcionam):

1. Supabase → **Authentication** → **URL Configuration**.
2. **Site URL**: cole o endereço do seu app (ex.: `https://listademercado-vini.netlify.app`).
3. Em **Redirect URLs**, clique em **Add URL** e adicione o mesmo endereço com `/**` no fim
   (ex.: `https://listademercado-vini.netlify.app/**`).
4. Salve.

## Passo 5 — Ativar a leitura de cupom por foto (opcional)

Sem este passo o app funciona normalmente; só o botão “📷 Lançar cupom” mostra um aviso.

**5.1 — Chave da API do Claude**
1. Acesse **console.anthropic.com**, crie uma conta e adicione créditos em **Billing** (é pré-pago).
2. Em **API Keys** → **Create Key**, copie a chave (começa com `sk-ant-…`). Ela só aparece uma vez.

**5.2 — Criar a função no Supabase**
1. Supabase → **Edge Functions** → **Deploy a new function** → **Via Editor**.
2. Nome da função: **`ler-cupom`** (exatamente assim).
3. Apague o código de exemplo, cole **todo** o conteúdo de `supabase/functions/ler-cupom/index.ts` e clique em **Deploy function**.
4. Ainda em Edge Functions, abra **Secrets** e adicione:
   - Name: `ANTHROPIC_API_KEY` — Value: a chave `sk-ant-…`
5. (Opcional) Para trocar o modelo, adicione o secret `CLAUDE_MODEL`. O padrão é `claude-sonnet-5-5`, que lê bem cupons amassados; um modelo menor sai mais barato, mas erra mais.

**Custo:** cada cupom lido é uma chamada à API do Claude, cobrada da **sua** conta da Anthropic (fica na casa de centavos por cupom, conforme o tamanho e o modelo; veja os preços atuais em anthropic.com/pricing). Para ninguém gastar seus créditos sem querer, a função já limita **30 leituras por pessoa por dia** — dá para mudar em `LIMITE_POR_DIA` no código da função. Acompanhe o gasto no painel da Anthropic.

## Passo 6 — Testar e convidar

1. Abra o endereço do app no celular.
2. **Criar conta** → confirme pelo link que chega no e-mail → **Entrar**.
3. **Criar lista** (ex.: “Casa da família”). Ela já vem com itens básicos, que você pode editar ou apagar.
4. Menu **⋯ → Família e convite → Enviar convite**: manda pelo WhatsApp um link que já leva a pessoa direto para a sua lista.
5. Para instalar: no iPhone, **Safari → Compartilhar → Adicionar à Tela de Início**; no Android, o próprio app oferece **Instalar**.

---

## Antes de abrir para muita gente

- **E-mails de confirmação**: o envio de e-mail que vem no Supabase é feito para testes e tem um limite baixo de mensagens por hora. Para uso público, configure um provedor de e-mail em **Authentication → Emails → SMTP Settings** (ex.: Resend, Brevo ou Amazon SES; vários têm plano grátis). Em **Authentication → Emails → Templates** dá para traduzir os e-mails para português.
- **Plano grátis do Supabase**: projetos grátis que ficam um tempo sem uso são pausados (é só reativar no painel). Com uso frequente, isso não acontece; se crescer, o plano pago resolve.
- **Termos e privacidade**: se for divulgar publicamente, vale ter uma página simples dizendo quais dados o app guarda (nome, e-mail, listas, compras) e para quê.

## Como atualizar o app depois

1. Edite os arquivos.
2. No arquivo `sw.js`, aumente a versão: `mercado-v1` → `mercado-v2` (assim os celulares baixam a versão nova).
3. No Netlify: **Deploys** → arraste a pasta de novo.

## E as lojas (App Store / Google Play)?

Quando o app estiver redondo, dá para empacotá-lo como app de loja sem reescrever: ferramentas como **PWABuilder** (pwabuilder.com) ou **Capacitor** geram o pacote a partir do endereço do site.
Custos das lojas: Google Play cobra uma taxa única de 25 dólares; a Apple cobra 99 dólares por ano, e revisa com mais rigor apps que são só um site “embrulhado”.

---

## Problemas comuns

| O que aparece | O que fazer |
|---|---|
| “Falta configurar” ao abrir | O `config.js` não foi preenchido (passo 3) ou foi enviado o arquivo antigo para o Netlify. |
| O link de confirmação abre uma página de erro | Confira **Site URL** e **Redirect URLs** (passo 4). |
| “Confirme seu e-mail primeiro” | A pessoa precisa tocar no link do e-mail (veja também a caixa de spam). |
| “A leitura de cupom ainda não foi configurada” | A função `ler-cupom` não foi criada, ou o nome está diferente (passo 5.2). |
| “Chave da API do Claude inválida” | Confira o secret `ANTHROPIC_API_KEY` e se a conta da Anthropic tem créditos. |
| Mudanças não aparecem na hora no outro celular | Rode o `schema.sql` de novo (ele liga o tempo real) e recarregue o app. |
