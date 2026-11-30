/* =====================================================================
   OtaMarket — app web (PWA) com cadastro, casas compartilhadas,
   preços e leitura de cupom fiscal por foto.
   Back-end: Supabase (login, banco, tempo real, função "ler-cupom").
   ===================================================================== */
"use strict";

const CFG = window.APP_CONFIG || {};
const configured = CFG.SUPABASE_URL && !/SEU-PROJETO/.test(CFG.SUPABASE_URL) && CFG.SUPABASE_KEY && !/COLE_AQUI/.test(CFG.SUPABASE_KEY);
const sb = (configured && window.supabase) ? window.supabase.createClient(CFG.SUPABASE_URL, CFG.SUPABASE_KEY, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
}) : null;

// ---------- categorias ----------
const CATS = [
  {id:"horti",   nm:"Hortifruti",          em:"🥬"},
  {id:"merc",    nm:"Mercearia",           em:"🥫"},
  {id:"carnes",  nm:"Carnes e Ovos",       em:"🥩"},
  {id:"lat",     nm:"Frios e Laticínios",  em:"🧀"},
  {id:"bebidas", nm:"Bebidas",             em:"🥤"},
  {id:"padaria", nm:"Padaria",             em:"🥖"},
  {id:"congel",  nm:"Congelados",          em:"🧊"},
  {id:"limp",    nm:"Limpeza",             em:"🧽"},
  {id:"hig",     nm:"Higiene",             em:"🧴"},
  {id:"outros",  nm:"Outros",              em:"📦"},
];
const CAT = Object.fromEntries(CATS.map(c=>[c.id,c]));
const KW = {
  lat:"leite creme de leite requeijao queijo manteiga margarina iogurte presunto mussarela peito de peru salame mortadela cream cheese ricota coalhada nata",
  horti:"cebola alho cenoura batata tomate alface salsao salsinha cebolinha coentro limao laranja mamao abacate uva banana maca pera manga abacaxi melancia melao morango kiwi abobora abobrinha berinjela pepino pimentao brocolis couve repolho rucula agriao espinafre mandioca aipim inhame beterraba chuchu quiabo gengibre hortela manjericao alecrim tomilho fruta legume verdura",
  merc:"arroz feijao macarrao massa farinha fuba sal acucar cafe tapioca azeite oleo vinagre molho de tomate extrato batata palha biscoito bolacha aveia granola achocolatado lentilha grao milho pipoca atum sardinha ketchup mostarda maionese tempero oregano pimenta caldo fermento amido maizena gelatina leite condensado cereal mel geleia castanha amendoim shoyu palmito",
  carnes:"ovo ovos carne carnes frango bacon linguica calabresa picanha patinho alcatra costela file peixe tilapia salmao bacalhau camarao carne moida bife coxa sobrecoxa moela",
  bebidas:"agua refrigerante suco cerveja vinho cha energetico refri coca guarana",
  padaria:"pao paes bisnaguinha torrada bolo",
  congel:"sorvete congelado pizza lasanha nuggets hamburguer polpa gelo",
  limp:"inox perflex sabao amaciante veja cif detergente desinfetante agua sanitaria cloro esponja saco de lixo lixo multiuso alcool vassoura pano limpa lustra moveis odorizador papel toalha",
  hig:"papel higienico shampoo xampu condicionador sabonete pasta de dente escova fio dental desodorante absorvente cotonete creme dental barbeador lamina hidratante protetor",
};
const norm = s => String(s||"").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g,"").trim();
const KW_PHRASES = Object.entries(KW).map(([cat, list])=>{
  const w = list.split(" "), ph = [];
  for (let i=0;i<w.length;i++){ ph.push(w[i]); if(w[i+1]) ph.push(w[i]+" "+w[i+1]); if(w[i+2]) ph.push(w[i]+" "+w[i+1]+" "+w[i+2]); }
  return [cat, ph.filter(p=>p.length>=3).map(p=>[p, new RegExp("(^|\\s)"+p+"(s|es)?(\\s|$)")])];
});
function guessCat(name){
  const n = norm(name); let best = null, bestLen = 0;
  for (const [cat, ph] of KW_PHRASES) for (const [p, re] of ph)
    if (p.length > bestLen && re.test(n)){ best = cat; bestLen = p.length; }
  return best || "outros";
}
const cap = s => s.charAt(0).toUpperCase()+s.slice(1);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g,c=>{const r=Math.random()*16|0;return (c==="x"?r:(r&3|8)).toString(16)}));
const pad = n => String(n).padStart(2,"0");
const dayKey = d => `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`;
const byName = (a,b)=>a.name.localeCompare(b.name,"pt-BR");
const LS = {
  get(k, d){ try{ const v = localStorage.getItem("mercado."+k); return v===null ? d : JSON.parse(v); }catch(e){ return d; } },
  set(k, v){ try{ localStorage.setItem("mercado."+k, JSON.stringify(v)); }catch(e){} },
  del(k){ try{ localStorage.removeItem("mercado."+k); }catch(e){} }
};
const COLORS = ["#1f8a4c","#3949ab","#c2410c","#7c3aed","#0e7490","#be185d","#4d7c0f","#b45309"];
const colorFor = id => { let h = 0; for (const c of String(id)) h = (h*31 + c.charCodeAt(0))|0; return COLORS[Math.abs(h)%COLORS.length]; };
const initials = n => (String(n||"?").trim().split(/\s+/).map(p=>p[0]).slice(0,2).join("") || "?").toUpperCase();

const credito = () => `<p class="credit">${esc(CFG.NOME_APP||"OtaMarket")} · Desenvolvido por ${esc(CFG.AUTOR||"Vinicius Salazar")}</p>`;

// ---------- senha forte ----------
const SENHA_REGRAS = [
  { id:"len", txt:"Pelo menos 8 caracteres", ok:s=>s.length>=8 },
  { id:"up",  txt:"Uma letra maiúscula",      ok:s=>/[A-ZÀ-Ý]/.test(s) },
  { id:"low", txt:"Uma letra minúscula",      ok:s=>/[a-zß-ÿ]/.test(s) },
  { id:"num", txt:"Um número",                ok:s=>/\d/.test(s) },
];
const senhaForte = s => SENHA_REGRAS.every(r=>r.ok(s));
const regrasHTML = () => `<ul class="pw-rules" id="pwRules">${SENHA_REGRAS.map(r=>`<li data-r="${r.id}">${r.txt}</li>`).join("")}<li data-r="igual" class="pw-match">As duas senhas são iguais</li></ul>`;
const confirmarHTML = (id) => `<label>Confirmar senha</label><div class="pw-wrap"><input id="${id}" type="password" autocomplete="new-password" required placeholder="Digite a senha de novo"></div>`;
function ligarRegras(inputId, btnId, confirmId){
  const inp = $(inputId), conf = $(confirmId), btn = $(btnId), ul = $("pwRules");
  const upd = ()=>{
    const v = inp.value, c = conf.value;
    SENHA_REGRAS.forEach(r=>ul.querySelector(`[data-r="${r.id}"]`).classList.toggle("feito", r.ok(v)));
    const iguais = !!v && v === c;
    const li = ul.querySelector('[data-r="igual"]');
    li.classList.toggle("feito", iguais);
    li.classList.toggle("erro", !!c && !iguais && c.length >= Math.min(v.length, 1) && (c.length >= v.length || !v.startsWith(c)));
    li.textContent = (!!c && !iguais && li.classList.contains("erro")) ? "As senhas não são iguais" : "As duas senhas são iguais";
    btn.disabled = !(senhaForte(v) && iguais);
  };
  inp.addEventListener("input", upd); conf.addEventListener("input", upd); upd();
  // mostrar/ocultar (vale para os dois campos)
  const eye = document.createElement("button"); eye.type = "button"; eye.className = "pw-eye"; eye.textContent = "Mostrar";
  eye.onclick = ()=>{ const t = inp.type==="password"; inp.type = conf.type = t ? "text" : "password"; eye.textContent = t ? "Ocultar" : "Mostrar"; };
  inp.parentNode.insertBefore(eye, inp.nextSibling);
  // não deixa colar na confirmação (para a pessoa realmente redigitar)
  conf.addEventListener("paste", e=>e.preventDefault());
}
const senhasIguais = (a, b) => $(a).value === $(b).value;

// ---------- estado ----------
let session = null, me = null;          // me = {id, email, nome}
let casas = [], casa = null, papel = "membro";
let membros = [];
let state = {items:[]};
let compras = [], comprasLoaded = false;
let tab = "casa", filter = "all", query = "", pview = LS.get("pview","ultimos");
let closed = LS.get("closed", {});
let loaded = false, channel = null;

const $ = id => document.getElementById(id);

// =====================================================================
//  ENTRADA: login, cadastro, senha, escolher/criar casa
// =====================================================================
const authView = $("authView"), appView = $("appView");
function showAuth(html){ appView.hidden = true; authView.hidden = false; authView.innerHTML = html; window.scrollTo(0,0); }
function showApp(){ authView.hidden = true; appView.hidden = false; }

// convite por link: ?convite=ABC123
(function(){
  const p = new URLSearchParams(location.search);
  const c = p.get("convite");
  if (c){ LS.set("convite", c.toUpperCase().slice(0,12)); history.replaceState(null, "", location.pathname + location.hash); }
})();

function screenSetup(){
  showAuth(`<div class="auth"><div class="logo">🛠️</div><h2>Falta configurar</h2>
    <p class="s">Abra o arquivo <b>config.js</b> e preencha o endereço e a chave do seu projeto Supabase (passo 3 do LEIA-ME).</p></div>`);
}

function screenLogin(mode="entrar", msg=""){
  const nome = CFG.NOME_APP || "OtaMarket";
  const convite = LS.get("convite", "");
  showAuth(`<div class="auth">
    <div class="logo">🛒</div><h2>${esc(nome)}</h2>
    <p class="s">${convite ? `Você foi convidado para uma lista de mercado.<br>Entre ou crie sua conta para participar.` : `O que falta em casa, o que já pegou no mercado<br>e quanto pagou em cada item.`}</p>
    <div class="card">
      <div class="seg"><button data-m="entrar" class="${mode==="entrar"?"on":""}">Entrar</button><button data-m="criar" class="${mode==="criar"?"on":""}">Criar conta</button></div>
      <form id="authForm" autocomplete="on">
        ${mode==="criar" ? `<label>Seu nome</label><input id="fNome" autocomplete="name" required maxlength="40" placeholder="Como quer ser chamado">` : ""}
        <label>E-mail</label><input id="fEmail" type="email" autocomplete="email" required placeholder="voce@email.com">
        <label>Senha</label><div class="pw-wrap"><input id="fSenha" type="password" autocomplete="${mode==="criar"?"new-password":"current-password"}" required ${mode==="criar"?'minlength="8" placeholder="Crie uma senha forte"':""}></div>
        ${mode==="criar" ? confirmarHTML("fSenha2") + regrasHTML() : ""}
        <button class="btn main" id="fBtn">${mode==="criar" ? "Criar conta" : "Entrar"}</button>
      </form>
      <div id="fMsg">${msg}</div>
      ${mode==="entrar" ? `<button class="link" id="fForgot">Esqueci minha senha</button>` : ""}
      ${mode==="entrar" && !convite ? `<p class="aviso-mudanca">🔁 Já usava o OtaMarket pelo endereço antigo? Entre com o <b>mesmo e-mail e senha</b>: suas listas continuam salvas.</p>` : ""}
    </div>
    ${isStandalone() ? "" : `<button class="link" id="fInstall">📲 Como colocar o app na tela inicial</button>`}
    ${credito()}
    </div>`);
  const fi = $("fInstall"); if (fi) fi.onclick = ()=>showInstallHelp(true);
  authView.querySelectorAll("[data-m]").forEach(b=>b.onclick=()=>screenLogin(b.dataset.m));
  const f = $("fForgot"); if (f) f.onclick = screenForgot;
  if (mode==="criar") ligarRegras("fSenha", "fBtn", "fSenha2");
  else { // no login também dá para ver a senha digitada
    const inp = $("fSenha"), eye = document.createElement("button");
    eye.type = "button"; eye.className = "pw-eye"; eye.textContent = "Mostrar"; eye.setAttribute("aria-label", "Mostrar senha");
    eye.onclick = ()=>{ const t = inp.type==="password"; inp.type = t ? "text" : "password"; eye.textContent = t ? "Ocultar" : "Mostrar"; eye.setAttribute("aria-label", t ? "Ocultar senha" : "Mostrar senha"); inp.focus(); };
    inp.parentNode.insertBefore(eye, inp.nextSibling);
  }
  $("authForm").onsubmit = async e=>{
    e.preventDefault();
    const btn = $("fBtn"), out = $("fMsg");
    const email = $("fEmail").value.trim(), senha = $("fSenha").value;
    btn.disabled = true; out.innerHTML = "";
    try{
      if (mode==="criar"){
        if (!senhaForte(senha)){ out.innerHTML = `<div class="err">A senha precisa cumprir todos os requisitos.</div>`; btn.disabled = false; return; }
        if (!senhasIguais("fSenha", "fSenha2")){ out.innerHTML = `<div class="err">As duas senhas não são iguais.</div>`; btn.disabled = false; return; }
        const nomeU = $("fNome").value.trim();
        const { data, error } = await sb.auth.signUp({ email, password: senha,
          options: { data: { nome: nomeU }, emailRedirectTo: location.origin + location.pathname } });
        if (error) throw error;
        if (!data.session){
          out.innerHTML = `<div class="info">Quase lá! Enviamos um link de confirmação para <b>${esc(email)}</b>. Abra o e-mail, toque no link e depois entre aqui.</div>`;
          btn.disabled = false; return;
        }
      } else {
        const { error } = await sb.auth.signInWithPassword({ email, password: senha });
        if (error) throw error;
      }
    }catch(err){
      out.innerHTML = `<div class="err">${esc(authError(err))}</div>`;
      btn.disabled = false;
    }
  };
}
function authError(err){
  const m = String(err && (err.message || err)).toLowerCase();
  if (m.includes("invalid login")) return "E-mail ou senha incorretos.";
  if (m.includes("email not confirmed")) return "Confirme seu e-mail primeiro: toque no link que enviamos.";
  if (m.includes("already registered") || m.includes("already been registered")) return "Já existe uma conta com esse e-mail. Toque em Entrar.";
  if (m.includes("weak") || (m.includes("password") && (m.includes("should") || m.includes("characters") || m.includes("at least")))) return "Senha fraca: use pelo menos 8 caracteres, com letra maiúscula, minúscula e número.";
  if (m.includes("pwned") || m.includes("leaked") || m.includes("compromised")) return "Essa senha já apareceu em vazamentos na internet. Escolha outra.";
  if (m.includes("email rate limit") || m.includes("over_email_send_rate_limit")) return "Muitos e-mails enviados agora. Tente de novo em alguns minutos.";
  if (m.includes("for security purposes") || m.includes("only request this after")) return "Aguarde um minuto antes de pedir outro e-mail.";
  if (m.includes("sending") && m.includes("email") || m.includes("unexpected_failure")) return "Não consegui enviar o e-mail agora. Tente de novo em alguns minutos.";
  if (m.includes("rate limit") || m.includes("too many")) return "Muitas tentativas seguidas. Espere um pouco e tente de novo.";
  if (m.includes("failed to fetch") || m.includes("network")) return "Sem conexão com a internet.";
  return "Não deu certo: " + (err && err.message ? err.message : "erro desconhecido");
}
function screenForgot(){
  showAuth(`<div class="auth"><div class="logo">🔑</div><h2>Recuperar senha</h2>
    <p class="s">Digite seu e-mail. Vamos enviar um link para você criar uma senha nova.</p>
    <div class="card"><form id="rf"><label>E-mail</label><input id="rEmail" type="email" required autocomplete="email">
    <button class="btn main" id="rBtn">Enviar link</button></form><div id="rMsg"></div>
    <button class="link" id="rBack">Voltar</button></div></div>`);
  $("rBack").onclick = ()=>screenLogin();
  $("rf").onsubmit = async e=>{
    e.preventDefault(); $("rBtn").disabled = true;
    const { error } = await sb.auth.resetPasswordForEmail($("rEmail").value.trim(), { redirectTo: location.origin + location.pathname });
    $("rMsg").innerHTML = error ? `<div class="err">${esc(authError(error))}</div>` : `<div class="info">Pronto! Confira seu e-mail e toque no link.</div>`;
    $("rBtn").disabled = false;
  };
}
function screenNewPassword(){
  showAuth(`<div class="auth"><div class="logo">🔑</div><h2>Nova senha</h2><p class="s">Escolha uma senha nova para sua conta.</p>
    <div class="card"><form id="np"><label>Nova senha</label><div class="pw-wrap"><input id="npS" type="password" minlength="8" required autocomplete="new-password"></div>${confirmarHTML("npS2")}${regrasHTML()}
    <button class="btn main" id="npB">Salvar senha</button></form><div id="npM"></div></div></div>`);
  ligarRegras("npS", "npB", "npS2");
  $("np").onsubmit = async e=>{
    e.preventDefault(); if (!senhaForte($("npS").value) || !senhasIguais("npS", "npS2")) return; $("npB").disabled = true;
    const { error } = await sb.auth.updateUser({ password: $("npS").value });
    if (error){ $("npM").innerHTML = `<div class="err">${esc(authError(error))}</div>`; $("npB").disabled = false; return; }
    toast("Senha atualizada"); afterLogin();
  };
}

function screenCasa(msg=""){
  const convite = LS.get("convite", "");
  const meuNome = me.nome || "";
  showAuth(`<div class="auth"><div class="logo">🏠</div><h2>Sua lista</h2>
    <p class="s">Crie uma lista nova ou entre na lista da sua família com o código de convite.</p>
    <div class="card">
      <div class="seg"><button data-m="nova" class="${convite?"":"on"}">Criar lista</button><button data-m="entrar" class="${convite?"on":""}">Tenho um código</button></div>
      <form id="cf">
        <label>Seu nome</label><input id="cNome" required maxlength="40" value="${esc(meuNome)}">
        <div id="cNova" ${convite?"hidden":""}><label>Nome da lista</label><input id="cCasa" maxlength="40" placeholder="Ex.: Casa da família"></div>
        <div id="cEntrar" ${convite?"":"hidden"}><label>Código de convite</label><input id="cCod" maxlength="12" value="${esc(convite)}" placeholder="Ex.: K7M2QX" style="text-transform:uppercase;letter-spacing:.15em;font-family:ui-monospace,monospace"></div>
        <button class="btn main" id="cBtn">${convite?"Entrar na lista":"Criar lista"}</button>
      </form><div id="cMsg">${msg}</div>
      ${casa ? `<button class="link" id="cBack">← Voltar para “${esc(casa.nome)}”</button>` : ""}
      <button class="link" id="cOut">Sair da conta</button>
    </div></div>`);
  if (casa) $("cBack").onclick = ()=>{ showApp(); render(); };
  let modo = convite ? "entrar" : "nova";
  authView.querySelectorAll("[data-m]").forEach(b=>b.onclick=()=>{
    modo = b.dataset.m;
    authView.querySelectorAll("[data-m]").forEach(x=>x.classList.toggle("on", x===b));
    $("cNova").hidden = modo!=="nova"; $("cEntrar").hidden = modo!=="entrar";
    $("cBtn").textContent = modo==="nova" ? "Criar lista" : "Entrar na lista";
  });
  $("cOut").onclick = logout;
  $("cf").onsubmit = async e=>{
    e.preventDefault(); $("cBtn").disabled = true; $("cMsg").innerHTML = "";
    const nomeU = $("cNome").value.trim();
    try{
      let id;
      if (modo==="nova"){
        const r = await sb.rpc("criar_casa", { p_nome: $("cCasa").value.trim() || "Minha casa", p_meu_nome: nomeU });
        if (r.error) throw r.error; id = r.data;
      } else {
        const r = await sb.rpc("entrar_casa", { p_codigo: $("cCod").value.trim(), p_meu_nome: nomeU });
        if (r.error) throw r.error; id = r.data;
        LS.del("convite");
      }
      LS.set("casa", id);
      await afterLogin();
    }catch(err){
      const m = String(err.message||err);
      $("cMsg").innerHTML = `<div class="err">${esc(m.includes("não encontrado") ? "Esse código não existe. Confira com quem te convidou." : authError(err))}</div>`;
      $("cBtn").disabled = false;
    }
  };
}

async function afterLogin(){
  // getUser vai à internet; se a rede falhar ao reabrir o app (comum no celular), usa a sessão salva
  // em vez de mandar a pessoa para o login
  let user = null, invalida = false;
  try{
    const r = await sb.auth.getUser();
    user = r.data && r.data.user;
    if (!user && r.error) invalida = [401,403].includes(r.error.status);
  }catch(e){}
  if (!user && !invalida){ const s2 = session || (await sb.auth.getSession()).data.session; user = s2 && s2.user; }
  if (!user){ screenLogin(); return; }
  me = { id: user.id, email: user.email, nome: (user.user_metadata && user.user_metadata.nome) || "", tourVisto: !!(user.user_metadata && user.user_metadata.tour_visto), ultimaCasa: (user.user_metadata && user.user_metadata.ultima_casa) || null };
  // casas de que participo
  const { data: ms, error } = await sb.from("membros").select("casa_id,papel,nome,casas(id,nome,codigo)").eq("user_id", me.id);
  if (error){ showAuth(`<div class="auth"><div class="logo">⚠️</div><h2>Sem conexão</h2><p class="s">${esc(authError(error))}</p><button class="btn main" onclick="location.reload()">Tentar de novo</button></div>`); return; }
  casas = (ms||[]).filter(m=>m.casas).map(m=>({ id:m.casas.id, nome:m.casas.nome, codigo:m.casas.codigo, papel:m.papel, meuNome:m.nome }));
  // convite pendente para uma casa em que ainda não estou
  const convite = LS.get("convite", "");
  if (convite && !casas.some(c=>c.codigo===convite)){ screenCasa(); return; }
  LS.del("convite");
  if (!casas.length){ screenCasa(); return; }
  // qual lista abrir: a última deste aparelho → a última da conta (vale em qualquer aparelho/endereço)
  // → a que tem mais itens (nunca cair numa lista vazia por acaso)
  let alvo = casas.find(c=>c.id===LS.get("casa", null)) || casas.find(c=>c.id===me.ultimaCasa);
  if (!alvo && casas.length > 1){
    const qts = await Promise.all(casas.map(c=>sb.from("itens").select("id", { count:"exact", head:true }).eq("casa_id", c.id).then(r=>r.count||0, ()=>0)));
    alvo = casas[qts.indexOf(Math.max(...qts))];
  }
  await openCasa(alvo || casas[0]);
}

async function logout(){
  try{ if (channel) await sb.removeChannel(channel); }catch(e){}
  channel = null;
  await sb.auth.signOut();
  LS.del("casa"); state = {items:[]}; compras = []; casa = null;
  screenLogin();
}

// =====================================================================
//  DADOS DA CASA (itens, compras, membros) + tempo real
// =====================================================================
async function openCasa(c){
  casa = c; papel = c.papel; LS.set("casa", c.id);
  if (me && me.ultimaCasa !== c.id){ me.ultimaCasa = c.id; sb.auth.updateUser({ data: { ultima_casa: c.id } }).catch(()=>{}); }
  if (c.meuNome) me.nome = c.meuNome;
  showApp();
  $("title").textContent = "🛒 " + (casas.length>1 ? c.nome : (CFG.NOME_APP && CFG.NOME_APP.length<=18 ? CFG.NOME_APP : "Mercado"));
  loaded = false; comprasLoaded = false;
  // cache local para abrir rápido / sem internet
  const cached = LS.get("cache."+c.id, null);
  if (cached){ state.items = cached.items||[]; compras = cached.compras||[]; loaded = true; comprasLoaded = true; }
  const h = location.hash.slice(1); if (["casa","mercado","precos"].includes(h)) tab = h;
  render();
  await Promise.all([loadItems(), loadCompras(), loadMembros()]);
  subscribe();
  logVisit();
  installHint();
  // o tutorial abre sozinho até a pessoa marcar "Não mostrar novamente" (vale para a conta, em qualquer aparelho)
  if (!me.tourVisto && !LS.get("tour."+me.id, false)) setTimeout(()=>openTour(), 500);
}
function saveCache(){ if (casa) LS.set("cache."+casa.id, {items: state.items, compras: compras.slice(0,60)}); }
const fromRow = r => ({ id:r.id, name:r.nome, cat: CAT[r.cat] ? r.cat : "outros", need:!!r.need, got:!!r.got });

async function loadItems(){
  const { data, error } = await sb.from("itens").select("id,nome,cat,need,got").eq("casa_id", casa.id).limit(2000);
  if (error){ setStatus("Sem conexão — mostrando a última versão salva"); loaded = true; render(); return; }
  state.items = data.map(fromRow); loaded = true; setStatus(""); saveCache(); render();
}
async function loadCompras(){
  const { data, error } = await sb.from("compras").select("*").eq("casa_id", casa.id).order("ts", {ascending:false}).limit(300);
  if (!error){
    compras = data.map(r=>({ ...r, ts: Date.parse(r.ts), total:Number(r.total), desconto:Number(r.desconto), itens: Array.isArray(r.itens)?r.itens:[] }));
    saveCache();
  }
  comprasLoaded = true; if (tab==="precos") render();
}
async function loadMembros(){
  const { data } = await sb.from("membros").select("user_id,nome,papel").eq("casa_id", casa.id);
  membros = data || [];
  const eu = membros.find(m=>m.user_id===me.id); if (eu){ papel = eu.papel; me.nome = eu.nome; }
}
function subscribe(){
  if (channel){ sb.removeChannel(channel); channel = null; }
  channel = sb.channel("casa-"+casa.id)
    .on("postgres_changes", { event:"*", schema:"public", table:"itens", filter:"casa_id=eq."+casa.id }, p=>{
      if (p.eventType==="DELETE"){ state.items = state.items.filter(i=>i.id!==p.old.id); }
      else {
        const row = fromRow(p.new), ix = state.items.findIndex(i=>i.id===row.id);
        if (pending.has(row.id)) return;            // edição local ainda saindo
        if (ix>=0) state.items[ix] = row; else state.items.push(row);
      }
      saveCache(); render();
    })
    .on("postgres_changes", { event:"*", schema:"public", table:"compras", filter:"casa_id=eq."+casa.id }, ()=>loadCompras())
    .on("postgres_changes", { event:"*", schema:"public", table:"membros", filter:"casa_id=eq."+casa.id }, ()=>loadMembros())
    .subscribe(st=>{ if (st==="SUBSCRIBED") setStatus(""); });
  // ao voltar para o app, recarrega (o celular pode ter pausado a conexão)
  document.onvisibilitychange = ()=>{ if (document.visibilityState==="visible" && casa){ loadItems(); loadCompras(); } };
}

// gravações: otimistas (a tela muda na hora) e revertidas se falharem
const pending = new Set();
async function dbWrite(ids, fn, onFail){
  ids.forEach(id=>pending.add(id));
  try{
    const { error } = await fn();
    if (error) throw error;
  }catch(e){
    if (onFail) onFail();
    toast(navigator.onLine===false ? "Sem internet — a alteração não foi salva" : "Não consegui salvar. Tente de novo.");
    loadItems();
  }finally{ setTimeout(()=>ids.forEach(id=>pending.delete(id)), 800); }
  saveCache();
}
const toRow = i => ({ id:i.id, casa_id:casa.id, nome:i.name, cat:i.cat, need:i.need, got:i.got });

// histórico (só o dono da casa consegue ler)
function logEvent(acao, item){
  if (!casa) return;
  sb.from("atividade").insert({ casa_id: casa.id, acao, item: item ? String(item).slice(0,80) : "" }).then(()=>{}, ()=>{});
}
function logVisit(){
  const k = "visit."+casa.id, today = dayKey(new Date());
  try{ if (sessionStorage.getItem(k)===today) return; sessionStorage.setItem(k, today); }catch(e){}
  logEvent("abriu");
}
function setStatus(t){ $("status").textContent = t; }

// =====================================================================
//  AÇÕES DA LISTA
// =====================================================================
function addItem(raw){
  const name = cap(raw.trim().replace(/\s+/g," ")).slice(0,80); if (!name) return;
  const ex = state.items.find(i=>norm(i.name)===norm(name));
  if (ex){
    const old = {...ex}; ex.need = true; ex.got = false; render();
    toast(`"${ex.name}" marcado como faltando`); logEvent("need", ex.name);
    dbWrite([ex.id], ()=>sb.from("itens").update({need:true, got:false}).eq("id", ex.id), ()=>Object.assign(ex, old));
  } else {
    const it = {id:uuid(), name, cat:guessCat(name), need:true, got:false};
    state.items.push(it); render();
    toast(`"${name}" adicionado`); logEvent("add", name);
    dbWrite([it.id], ()=>sb.from("itens").insert(toRow(it)), ()=>{ state.items = state.items.filter(i=>i.id!==it.id); });
  }
}
function tapItem(id){
  const it = state.items.find(i=>i.id===id); if(!it) return;
  const old = {...it};
  if (tab==="casa"){ it.need = !it.need; if(!it.need) it.got = false; logEvent(it.need?"need":"unneed", it.name); }
  else { it.got = !it.got; logEvent(it.got?"got":"ungot", it.name); }
  if (navigator.vibrate) try{navigator.vibrate(8)}catch(e){}
  render();
  dbWrite([id], ()=>sb.from("itens").update({need:it.need, got:it.got}).eq("id", id), ()=>{ Object.assign(it, old); render(); });
}
let undoData = null;
function snapshotUndo(){ undoData = state.items.map(i=>({...i})); }
async function bulk(changeFn, ids, label){
  snapshotUndo();
  const changed = state.items.filter(i=>ids.includes(i.id));
  changed.forEach(changeFn);
  render();
  await dbWrite(ids, ()=>sb.from("itens").upsert(changed.map(toRow)), null);
  if (label) logEvent(label.acao, label.item);
}
function finishTrip(){
  const got = state.items.filter(i=>i.need && i.got);
  if (!got.length){ toast("Nenhum item marcado como pego"); return; }
  bulk(i=>{ i.need=false; i.got=false; }, got.map(i=>i.id), {acao:"finish", item:`(${got.length} ite${got.length===1?"m":"ns"})`});
  const left = state.items.filter(i=>i.need).length;
  toast(left ? `Compra finalizada · ${left} ainda faltando` : "Compra finalizada 🎉", true);
  setTimeout(()=>{
    openSheet(`<h3>🧾 Lançar o cupom?</h3><p style="color:var(--muted);margin:0;font-size:14px">Tire uma foto do cupom fiscal e os preços entram na aba Preços.</p>
      <div class="acts"><button class="btn-ghost" id="fsNo">Agora não</button><button class="btn-ok" id="fsYes">📷 Tirar foto</button></div>`);
    $("fsNo").onclick = closeSheet;
    $("fsYes").onclick = ()=>{ closeSheet(); startScan(); };
  }, 600);
}
async function undo(){
  if (!undoData) return;
  const snap = undoData; undoData = null;
  const nowIds = new Set(state.items.map(i=>i.id));
  state.items = snap; render();
  await dbWrite(snap.map(i=>i.id), ()=>sb.from("itens").upsert(snap.map(toRow)), null);
  // itens criados depois do snapshot continuam; itens apagados voltam
  logEvent("undo");
  void nowIds;
}

// =====================================================================
//  SUGESTÕES (a lista começa zerada; a pessoa escolhe o que quer)
// =====================================================================
function pendingSuggestions(){
  const have = new Set(state.items.map(i=>norm(i.name)));
  return (CFG.SUGESTOES||[]).filter(n=>!have.has(norm(n)));
}
function suggestionChips(){
  const sug = pendingSuggestions();
  if (!sug.length) return `<p class="note">Você já tem todas as sugestões na lista.</p>`;
  let html = "";
  for (const c of CATS){
    const its = sug.filter(n=>guessCat(n)===c.id);
    if (!its.length) continue;
    html += `<div class="sug-cat">${c.em} ${c.nm}</div><div class="sug-row">${its.map(n=>`<button class="sug" data-sug="${esc(n)}">+ ${esc(n)}</button>`).join("")}</div>`;
  }
  return html;
}
function emptyWithSuggestions(){
  return `<div class="empty" style="padding:30px 10px 6px"><div class="big">🧺</div><p style="margin:6px 0 0"><b>Sua lista está vazia.</b><br>Digite no campo acima, toque nas sugestões abaixo<br>ou importe uma lista que você já tem.</p>
    <button class="btn alt" data-act="import" style="max-width:280px;margin:14px auto 0">📥 Importar lista (Notas, WhatsApp…)</button></div>
    <div class="box2"><h4>💡 Sugestões</h4><p class="note" style="margin:0 0 8px">Toque no que vocês costumam comprar.</p>${suggestionChips()}
    <button class="btn alt" data-act="sugall" style="margin-top:14px">Adicionar todas as sugestões</button></div>`;
}
function addSuggestion(name){
  if (state.items.some(i=>norm(i.name)===norm(name))) return;
  const it = {id:uuid(), name, cat:guessCat(name), need:false, got:false};
  state.items.push(it); render();
  if (sheetBg.classList.contains("show") && $("sugBody")) $("sugBody").innerHTML = suggestionChips();
  toast(`"${name}" adicionado à lista`); logEvent("add", name);
  dbWrite([it.id], ()=>sb.from("itens").insert(toRow(it)), ()=>{ state.items = state.items.filter(i=>i.id!==it.id); render(); });
}
function addAllSuggestions(){
  const novos = pendingSuggestions().map(n=>({id:uuid(), name:n, cat:guessCat(n), need:false, got:false}));
  if (!novos.length) return;
  state.items.push(...novos); render(); closeSheet();
  toast(`${novos.length} itens adicionados. Agora marque o que está faltando.`);
  logEvent("bulk", `(${novos.length} sugestões)`);
  dbWrite(novos.map(i=>i.id), ()=>sb.from("itens").insert(novos.map(toRow)), ()=>{ const ids = new Set(novos.map(i=>i.id)); state.items = state.items.filter(i=>!ids.has(i.id)); render(); });
}
function openSuggestions(){
  openSheet(`<h3>💡 Sugestões de itens</h3><p class="note" style="margin:0 0 6px">Toque para adicionar à lista. Depois é só marcar o que está faltando.</p>
    <div id="sugBody">${suggestionChips()}</div>
    <div class="acts"><button class="btn-ghost" id="sgClose">Fechar</button>${pendingSuggestions().length ? `<button class="btn-ok" id="sgAll">Adicionar todas</button>` : ""}</div>`);
  $("sgClose").onclick = closeSheet;
  const a = $("sgAll"); if (a) a.onclick = addAllSuggestions;
  $("sugBody").onclick = e=>{ const b = e.target.closest("[data-sug]"); if (b) addSuggestion(b.dataset.sug); };
}

// =====================================================================
//  TELA
// =====================================================================
const check = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
function itemHTML(i){
  if (tab==="casa"){
    return `<div class="it ${i.need?"need":"off"}" data-id="${esc(i.id)}">
      <span class="box" style="${i.need?"background:var(--green);border-color:var(--green)":""}">${i.need?check:""}</span>
      <span class="name">${esc(i.name)}</span>
      ${i.need?`<span class="tag">Falta</span>`:""}
      <button class="more" data-edit="${esc(i.id)}" aria-label="Editar">⋮</button></div>`;
  }
  return `<div class="it ${i.got?"done":""}" data-id="${esc(i.id)}">
    <span class="box">${check}</span>
    <span class="name">${esc(i.name)}</span>
    <button class="more" data-edit="${esc(i.id)}" aria-label="Editar">⋮</button></div>`;
}
function section(key, c, its, label){
  return `<section class="cat ${closed[key]?"closed":""}">
    <div class="cat-h" data-toggle="${key}"><span class="em">${c.em}</span><span class="nm">${label||c.nm}</span><span class="ct">${its.length}</span><span class="chev">▼</span></div>
    <div class="items">${its.map(itemHTML).join("")}</div></section>`;
}
// No computador as categorias ficam em colunas fixas: a distribuição usa um "peso"
// que não muda ao marcar itens, então nada pula de coluna enquanto você marca.
function nCols(){ return innerWidth >= 1300 ? 4 : innerWidth >= 900 ? 3 : 1; }
function colunas(blocos){
  const n = nCols();
  if (n === 1 || blocos.length < 2) return blocos.map(b=>b.html).join("");
  const cols = Array.from({length:n}, ()=>({h:0, html:""}));
  for (const b of blocos){ const c = cols.reduce((a,x)=>x.h < a.h ? x : a); c.html += b.html; c.h += b.peso + 2; }
  return `<div class="cols">${cols.map(c=>`<div class="col">${c.html}</div>`).join("")}</div>`;
}
let _nc = nCols();
addEventListener("resize", ()=>{ const n = nCols(); if (n !== _nc){ _nc = n; if (tab !== "precos") render(); } });
function render(){
  if (!casa) return;
  const items = state.items;
  const needs = items.filter(i=>i.need);
  const got = needs.filter(i=>i.got).length;
  $("nCasa").textContent = items.length;
  $("nMerc").textContent = needs.length;
  document.querySelectorAll(".tab").forEach(b=>b.classList.toggle("on", b.dataset.tab===tab));
  document.body.dataset.tab = tab; document.body.dataset.pview = pview;
  const sub = $("sub"), prog = $("progWrap");
  $("addForm").querySelector("button").style.display = tab==="precos" ? "none" : "";
  if (tab==="precos"){ prog.style.display = "none"; renderPrecos(); return; }
  if (tab==="casa"){
    sub.textContent = loaded ? `${needs.length} ite${needs.length===1?"m":"ns"} faltando em casa` : "Carregando…";
    prog.style.display = "none";
    $("addInput").placeholder = "Buscar ou adicionar item…";
  } else {
    sub.textContent = needs.length ? `${got} de ${needs.length} no carrinho` : "Nada pra comprar";
    prog.style.display = ""; $("bar").style.width = needs.length ? (got/needs.length*100)+"%" : "0";
    $("addInput").placeholder = "Esqueceu algo? Adicione aqui…";
  }
  $("chips").innerHTML = tab==="casa" ? [["all","Todos"],["need","Só o que falta"],["have","Tenho em casa"]]
      .map(([k,l])=>`<button class="chip ${filter===k?"on":""}" data-f="${k}">${l}</button>`).join("") : "";
  $("bottomRow").innerHTML = tab==="casa"
    ? `<button id="shareBtn">📋 Copiar lista</button><button class="primary" id="goBtn">🛒 Ir às compras (${needs.length})</button>`
    : `<button id="shareBtn">📋 Copiar lista</button><button class="primary" id="finishBtn">✓ Finalizar compra</button>`;

  const list = $("list"), q = norm(query);
  const match = i => !q || norm(i.name).includes(q);
  let html = "";
  if (tab==="casa"){
    if (!items.length){ list.innerHTML = loaded ? emptyWithSuggestions() : ""; return; }
    let pool = items.filter(match);
    if (filter==="need") pool = pool.filter(i=>i.need);
    if (filter==="have") pool = pool.filter(i=>!i.need);
    if (!q) html += `<p class="lead">Toque no que está <b>faltando</b> em casa. Esses itens vão para a aba <b>Mercado</b>.</p>`;
    const bc = [];
    for (const c of CATS){ const its = pool.filter(i=>i.cat===c.id).sort(byName); if (its.length) bc.push({html: section(c.id, c, its), peso: closed[c.id] ? 0 : its.length}); }
    html += colunas(bc);
    if (q && !items.some(i=>norm(i.name)===q)) html += `<div class="addrow" data-act="addq">＋ Adicionar "${esc(cap(query.trim()))}" como faltando</div>`;
    if (!pool.length && !q) html += `<div class="empty"><p>Nada aqui.</p></div>`;
    // enquanto a lista é pequena, as sugestões continuam aparecendo no fim
    if (!q && filter==="all" && items.length < 25 && pendingSuggestions().length)
      html += `<div class="box2"><h4>💡 Sugestões</h4><p class="note" style="margin:0 0 8px">Toque para adicionar à lista.</p>${suggestionChips()}
        <button class="btn alt" data-act="sugall" style="margin-top:14px">Adicionar todas</button></div>`;
  } else {
    if (!needs.length){ list.innerHTML = `<div class="empty"><div class="big">✅</div><p>Nada faltando.<br>Marque na aba <b>Em casa</b> o que precisa comprar.</p></div>`; return; }
    const pend = needs.filter(i=>!i.got && match(i));
    // peso = tudo que falta da categoria (inclusive o que já foi pro carrinho): marcar não reorganiza as colunas
    const bm = [];
    for (const c of CATS){ const its = pend.filter(i=>i.cat===c.id).sort(byName); const tot = needs.filter(i=>i.cat===c.id && match(i)).length;
      if (its.length) bm.push({html: section("m_"+c.id, c, its), peso: closed["m_"+c.id] ? 0 : tot});
      // categoria que já foi toda pro carrinho continua no lugar (só no computador), pra nada pular de coluna
      else if (tot && nCols() > 1) bm.push({html: `<section class="cat feita"><div class="cat-h"><span class="em">${c.em}</span><span class="nm">${c.nm}</span><span class="ct">✓</span></div></section>`, peso: closed["m_"+c.id] ? 0 : tot}); }
    html += colunas(bm);
    if (!needs.some(i=>!i.got)) html += `<div class="allset">🎉 Pegou tudo! Toque em “Finalizar compra”.</div>`;
    const done = needs.filter(i=>i.got && match(i)).sort(byName);
    if (done.length) html += `<div class="cart"><div class="cart-h"><span>✓ No carrinho</span></div>${section("m___done",{em:"🛒"},done,"Já peguei")}</div>`;
    if (q && !items.some(i=>norm(i.name)===q)) html += `<div class="addrow" data-act="addq">＋ Adicionar "${esc(cap(query.trim()))}"</div>`;
  }
  list.innerHTML = html;
}

// =====================================================================
//  PREÇOS, COMPRAS E RELATÓRIO
// =====================================================================
const brl = v => "R$ " + Number(v||0).toLocaleString("pt-BR",{minimumFractionDigits:2, maximumFractionDigits:2});
const fdate = ts => new Date(ts).toLocaleDateString("pt-BR",{day:"2-digit", month:"2-digit"});
const fdateL = ts => new Date(ts).toLocaleDateString("pt-BR",{weekday:"short", day:"2-digit", month:"short", year:"numeric"});
function itemKey(e){ return e.itemId || ("n:" + norm(e.nome||e.desc||"")); }
function itemName(e){ const it = state.items.find(i=>i.id===e.itemId); return it ? it.name : (e.nome || e.desc); }
function itemCat(e){ const it = state.items.find(i=>i.id===e.itemId); return it ? it.cat : (CAT[e.cat] ? e.cat : "outros"); }
function priceTable(){
  const map = {};
  for (const c of compras.slice().sort((a,b)=>a.ts-b.ts)){
    const agg = {};
    for (const e of c.itens){
      const k = itemKey(e);
      const a = agg[k] || (agg[k] = {e, qtd:0, total:0, bruto:0, desc:0});
      a.qtd += Number(e.qtd)||0; a.total += Number(e.total)||0; a.bruto += (Number(e.preco)||0)*(Number(e.qtd)||0); a.desc += Number(e.desconto)||0;
    }
    for (const [k,a] of Object.entries(agg)){
      (map[k] = map[k] || {e:a.e, hist:[]}).hist.push({ts:c.ts, loja:c.loja||"", un:a.e.un||"un",
        unit: a.qtd ? (a.bruto - a.desc)/a.qtd : a.total, list: a.qtd ? a.bruto/a.qtd : a.bruto});
    }
  }
  return Object.entries(map).map(([k,v])=>{
    const last = v.hist[v.hist.length-1], prev = v.hist.length>1 ? v.hist[v.hist.length-2] : null;
    return {key:k, name:itemName(v.e), cat:itemCat(v.e), last, prev, change: prev && prev.unit ? (last.unit - prev.unit)/prev.unit : null};
  });
}
function varBadge(r){
  if (r.change===null) return `<span class="var new">1ª compra</span>`;
  const pct = Math.round(r.change*1000)/10;
  if (Math.abs(pct) < 0.5) return `<span class="var eq">= igual</span>`;
  return pct > 0 ? `<span class="var up">▲ ${pct.toLocaleString("pt-BR")}%</span>` : `<span class="var down">▼ ${Math.abs(pct).toLocaleString("pt-BR")}%</span>`;
}
function renderPrecos(){
  const n = compras.length;
  $("sub").textContent = n ? `${n} compra${n>1?"s":""} registrada${n>1?"s":""} · última em ${fdate(compras[0].ts)}` : "Nenhuma compra registrada";
  $("addInput").placeholder = "Buscar preço de um item…";
  $("chips").innerHTML = [["ultimos","Últimos preços"],["compras","Compras"],["relatorio","Relatório"]]
    .map(([k,l])=>`<button class="chip ${pview===k?"on":""}" data-f="${k}">${l}</button>`).join("");
  LS.set("pview", pview);
  $("bottomRow").innerHTML = `<button id="repBtn">📋 Relatório</button><button class="primary" id="scanBtn">📷 Lançar cupom</button>`;
  const list = $("list");
  if (!comprasLoaded){ list.innerHTML = `<div class="empty"><p>Carregando compras…</p></div>`; return; }
  if (!n){ list.innerHTML = `<div class="empty"><div class="big">🧾</div><p>Nenhuma compra ainda.<br>Toque em <b>📷 Lançar cupom</b> e tire a foto do cupom fiscal.</p></div>`; return; }
  const q = norm(query);
  let html = "";
  if (pview==="ultimos"){
    const rows = priceTable().filter(r=>!q || norm(r.name).includes(q));
    const ups = rows.filter(r=>r.change!==null && r.change>0.005).length, downs = rows.filter(r=>r.change!==null && r.change<-0.005).length;
    if (!q) html += `<p class="lead">Preço pago por unidade ou por kg, já com desconto. ${n>1 ? `Desde a compra anterior de cada item: <b>${ups}</b> subiram e <b>${downs}</b> caíram.` : "A partir da próxima compra aparece se cada item subiu ou caiu."}</p>`;
    for (const c of CATS){
      const its = rows.filter(r=>r.cat===c.id).sort((a,b)=>a.name.localeCompare(b.name,"pt-BR"));
      if (!its.length) continue;
      html += `<section class="cat ${closed["p_"+c.id]?"closed":""}"><div class="cat-h" data-toggle="p_${c.id}"><span class="em">${c.em}</span><span class="nm">${c.nm}</span><span class="ct">${its.length}</span><span class="chev">▼</span></div><div class="items">` +
        its.map(r=>{
          const L = r.last, per = L.un==="kg" ? "/kg" : "/un";
          const disc = L.list - L.unit > 0.009 ? `<div class="old">${brl(L.list)}</div>` : "";
          const extra = r.prev ? ` · antes ${brl(r.prev.unit)}` : "";
          return `<div class="pr"><div class="l"><div class="nm2">${esc(r.name)}</div><div class="meta">${esc(L.loja)} · ${fdate(L.ts)}${extra}</div></div>
            <div class="r">${disc}<div class="val">${brl(L.unit)}<small>${per}</small></div>${varBadge(r)}</div></div>`;
        }).join("") + `</div></section>`;
    }
    if (!rows.length) html += `<div class="empty"><p>Nenhum preço para “${esc(query)}”.</p></div>`;
  } else if (pview==="compras"){
    for (const c of compras){
      const its = c.itens.filter(e=>!q || norm(itemName(e)).includes(q) || norm(e.desc||"").includes(q));
      if (q && !its.length) continue;
      html += `<div class="cp ${q?"open":""}"><div class="cp-h" data-cp="1"><div class="d"><b>${esc(c.loja||"Mercado")}${c.unidade?` <span style="font-weight:500;color:var(--muted)">· ${esc(c.unidade)}</span>`:""}</b><span>${fdateL(c.ts)} · ${c.itens.length} itens${c.desconto?` · economizou ${brl(c.desconto)}`:""}</span></div><div class="t">${brl(c.total)}</div></div>
        <div class="body">${its.map(e=>{
          const q2 = e.un==="kg" ? `${Number(e.qtd).toLocaleString("pt-BR",{maximumFractionDigits:3})} kg × ${brl(e.preco)}` : `${e.qtd} × ${brl(e.preco)}`;
          return `<div class="trow"><span>${esc(itemName(e))}<br><small style="color:var(--muted)">${q2}${e.desconto?` · desc. ${brl(e.desconto)}`:""}</small></span><span>${brl(e.total)}</span></div>`;
        }).join("")}<button class="link" data-delcompra="${esc(c.id)}" style="color:#b42318">Apagar esta compra</button></div></div>`;
    }
    if (!html) html = `<div class="empty"><p>Nenhuma compra com “${esc(query)}”.</p></div>`;
  } else {
    const refD = new Date(compras[0].ts), mk = d => `${d.getFullYear()}-${d.getMonth()}`;
    const mes = compras.filter(c=>mk(new Date(c.ts))===mk(refD));
    const total = mes.reduce((s,c)=>s+Number(c.total||0),0), desc = mes.reduce((s,c)=>s+Number(c.desconto||0),0);
    html += `<p class="lead">Resumo de <b>${refD.toLocaleDateString("pt-BR",{month:"long", year:"numeric"})}</b>.</p><div class="kpis">
      <div class="kpi"><div class="k">Gasto no mês</div><div class="v">${brl(total)}</div></div>
      <div class="kpi"><div class="k">Compras</div><div class="v">${mes.length}</div></div>
      <div class="kpi"><div class="k">Economia em descontos</div><div class="v g">${brl(desc)}</div></div>
      <div class="kpi"><div class="k">Ticket médio</div><div class="v">${brl(mes.length ? total/mes.length : 0)}</div></div></div>`;
    const porCat = {};
    for (const c of mes) for (const e of c.itens){ const k = itemCat(e); porCat[k] = (porCat[k]||0) + Number(e.total||0); }
    const cats = Object.entries(porCat).sort((a,b)=>b[1]-a[1]); const mx = cats.length ? cats[0][1] : 1;
    html += `<div class="box2"><h4>Gasto por categoria</h4>` + cats.map(([k,v])=>`<div class="brow"><span>${CAT[k].em} ${CAT[k].nm}</span><div class="bt"><div style="width:${(v/mx*100).toFixed(1)}%"></div></div><span class="bv">${brl(v)}</span></div>`).join("") + `</div>`;
    const porItem = {};
    for (const c of mes) for (const e of c.itens){ const k = itemKey(e); (porItem[k] = porItem[k] || {name:itemName(e), v:0}).v += Number(e.total||0); }
    const top = Object.values(porItem).sort((a,b)=>b.v-a.v).slice(0,8);
    html += `<div class="box2"><h4>Onde mais foi o dinheiro</h4>` + top.map(t=>`<div class="trow"><span>${esc(t.name)}</span><span>${brl(t.v)}</span></div>`).join("") + `</div>`;
    const rows = priceTable().filter(r=>r.change!==null);
    if (rows.length){
      const up = rows.filter(r=>r.change>0.005).sort((a,b)=>b.change-a.change).slice(0,5);
      const dn = rows.filter(r=>r.change<-0.005).sort((a,b)=>a.change-b.change).slice(0,5);
      const li = r=>`<div class="trow"><span>${esc(r.name)}<br><small style="color:var(--muted)">${brl(r.prev.unit)} → ${brl(r.last.unit)}</small></span><span>${varBadge(r)}</span></div>`;
      html += `<div class="box2"><h4>📈 Mais subiram</h4>${up.length ? up.map(li).join("") : `<p class="note">Nenhum item subiu.</p>`}</div>`;
      html += `<div class="box2"><h4>📉 Mais caíram</h4>${dn.length ? dn.map(li).join("") : `<p class="note">Nenhum item caiu.</p>`}</div>`;
    } else html += `<p class="note">📈 Quando o mesmo item aparecer em duas compras, o relatório mostra o que subiu e o que caiu.</p>`;
  }
  list.innerHTML = html;
}
async function copyReport(){
  if (!compras.length){ toast("Nenhuma compra registrada ainda"); return; }
  const c = compras[0];
  let t = `🧾 *Compra ${fdate(c.ts)} — ${c.loja||"Mercado"}*\nTotal: ${brl(c.total)} · ${c.itens.length} itens`;
  if (c.desconto) t += `\nEconomia em descontos: ${brl(c.desconto)}`;
  const porCat = {};
  for (const e of c.itens){ const k = itemCat(e); porCat[k] = (porCat[k]||0) + Number(e.total||0); }
  t += "\n\n*Por categoria*\n" + Object.entries(porCat).sort((a,b)=>b[1]-a[1]).map(([k,v])=>`${CAT[k].em} ${CAT[k].nm}: ${brl(v)}`).join("\n");
  const rows = priceTable().filter(r=>r.change!==null && Math.abs(r.change)>0.005).sort((a,b)=>b.change-a.change);
  if (rows.length) t += "\n\n*Variação de preços*\n" + rows.map(r=>`${r.change>0?"▲":"▼"} ${r.name}: ${brl(r.prev.unit)} → ${brl(r.last.unit)}`).join("\n");
  shareText(t, "Relatório copiado");
}
async function shareText(t, okMsg){
  if (navigator.share){ try{ await navigator.share({ text: t }); return; }catch(e){ if (e && e.name==="AbortError") return; } }
  try{ await navigator.clipboard.writeText(t); toast(okMsg); }
  catch(e){
    openSheet(`<h3>Copiar</h3><textarea readonly id="cp">${esc(t)}</textarea><div class="acts"><button class="btn-ok" id="cpOk">Fechar</button></div>`);
    const ta = $("cp"); ta.focus(); ta.select(); $("cpOk").onclick = closeSheet;
  }
}
function copyList(){
  const pend = state.items.filter(i=>i.need && !i.got);
  let txt = "🛒 *Lista de mercado* (OtaMarket)\n";
  for (const c of CATS){
    const its = pend.filter(i=>i.cat===c.id).sort(byName);
    if (its.length) txt += `\n${c.em} *${c.nm}*\n` + its.map(i=>`• ${i.name}`).join("\n") + "\n";
  }
  if (!pend.length) txt += "\nNada faltando ✅";
  shareText(txt, "Lista copiada — é só colar no WhatsApp");
}

// =====================================================================
//  LER CUPOM FISCAL POR FOTO (função "ler-cupom" no Supabase)
// =====================================================================
let scanData = null, scanBusy = false;
function startScan(){
  openSheet(`<h3>📷 Lançar cupom fiscal</h3>
    <p style="color:var(--muted);margin:0 0 4px;font-size:14px">Fotografe o cupom inteiro, do nome do mercado até o total, com boa luz. Se for comprido, escolha várias fotos da galeria.</p>
    <div class="menu" style="margin-top:12px"><button id="scCam">📷 Tirar foto agora</button><button id="scGal">🖼 Escolher da galeria (até 4)</button></div>
    <div class="acts"><button class="btn-ghost" id="scNo">Cancelar</button></div>`);
  $("scNo").onclick = closeSheet;
  $("scCam").onclick = ()=>{ const i = $("receiptInput"); i.value = ""; i.click(); };
  $("scGal").onclick = ()=>{ const i = $("receiptInputGal"); i.value = ""; i.click(); };
}
$("receiptInput").addEventListener("change", e=>{ const f = [...e.target.files]; if (f.length) readReceipt(f); });
$("receiptInputGal").addEventListener("change", e=>{ const f = [...e.target.files]; if (f.length) readReceipt(f.slice(0,4)); });

// reduz a foto (o cupom continua legível) para enviar rápido
function shrink(file, max=1800){
  return new Promise((res, rej)=>{
    const url = URL.createObjectURL(file), img = new Image();
    img.onload = ()=>{
      const k = Math.min(1, max/Math.max(img.width, img.height));
      const c = document.createElement("canvas"); c.width = Math.round(img.width*k); c.height = Math.round(img.height*k);
      c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      res({ tipo:"image/jpeg", dados: c.toDataURL("image/jpeg", 0.82).split(",")[1] });
    };
    img.onerror = ()=>{ URL.revokeObjectURL(url); rej(new Error("imagem")); };
    img.src = url;
  });
}
async function readReceipt(files){
  if (scanBusy) return; scanBusy = true;
  let cancelado = false;
  openSheet(`<h3>Lendo o cupom…</h3><div class="spin"></div><p style="color:var(--muted);text-align:center;font-size:14px;margin:0">Isso leva uns 15 a 40 segundos.</p>
    <div class="acts"><button class="btn-ghost" id="scStop">Cancelar</button></div>`);
  $("scStop").onclick = ()=>{ cancelado = true; scanBusy = false; closeSheet(); };
  try{
    const imagens = await Promise.all(files.map(f=>shrink(f)));
    const catalogo = state.items.map(i=>({id:i.id, nome:i.name, cat:i.cat}));
    const { data, error } = await sb.functions.invoke("ler-cupom", { body: { imagens, catalogo } });
    if (cancelado) return;
    if (error){
      let det = ""; try{ det = (await error.context.json()).erro || ""; }catch(e){}
      throw new Error(det || error.message || "falha");
    }
    if (!data || !Array.isArray(data.itens) || !data.itens.length) throw new Error("Não encontrei itens nessa foto.");
    scanData = normalizeScan(data);
    reviewScan();
  }catch(e){
    if (cancelado) return;
    const m = String(e && e.message || e);
    const msg = /imagem/.test(m) ? "Não consegui abrir essa foto. Tente outra imagem."
      : /not found|404|FunctionsFetchError|Failed to send/i.test(m) ? "A leitura de cupom ainda não foi configurada neste app (passo 5 do LEIA-ME)."
      : /chave|API key|ANTHROPIC/i.test(m) ? "A leitura de cupom está sem a chave da API do Claude (passo 5 do LEIA-ME)."
      : m.length < 160 ? m : "Algo deu errado na leitura. Tente de novo com uma foto mais nítida.";
    openSheet(`<h3>Não deu certo</h3><p style="margin:0;font-size:15px">${esc(msg)}</p><div class="acts"><button class="btn-ghost" id="erNo">Fechar</button><button class="btn-ok" id="erRe">Tentar de novo</button></div>`);
    $("erNo").onclick = closeSheet; $("erRe").onclick = startScan;
  }finally{ scanBusy = false; }
}
const num = v => { const n = typeof v === "string" ? parseFloat(v.replace(",", ".")) : Number(v); return isFinite(n) ? n : 0; };
const r2 = v => Math.round(v*100)/100;
function normalizeScan(r){
  let ts = Date.parse(r.data); if (!isFinite(ts)) ts = Date.now();
  const itens = r.itens.map(e=>{
    const id = e.itemId && state.items.some(i=>i.id===e.itemId) ? String(e.itemId) : null;
    const it = id ? state.items.find(i=>i.id===id) : null;
    const qtd = num(e.qtd) || 1, preco = r2(num(e.preco)), desconto = r2(Math.abs(num(e.desconto)));
    let total = r2(num(e.total)); if (!total) total = r2(qtd*preco - desconto);
    const nomeNovo = cap(String(e.nomeNovo || e.desc || "Item").trim()).slice(0,60);
    return {desc:String(e.desc||"").slice(0,80), itemId:id, nome: it ? it.name : nomeNovo,
      cat: it ? it.cat : (CAT[e.cat] ? e.cat : guessCat(nomeNovo)), qtd, un: e.un==="kg" ? "kg" : "un", preco, desconto, total};
  });
  return {ts, loja:String(r.loja||"Mercado").slice(0,60), unidade:String(r.unidade||"").slice(0,80),
    total: r2(num(r.total)) || r2(itens.reduce((s,e)=>s+e.total,0)), desconto: r2(num(r.desconto)) || r2(itens.reduce((s,e)=>s+e.desconto,0)),
    pagamento:String(r.pagamento||"").slice(0,60), duvidas:(Array.isArray(r.duvidas)?r.duvidas:[]).filter(Boolean).map(String).slice(0,10), itens};
}
function reviewScan(){
  const d = scanData;
  const soma = r2(d.itens.reduce((s,e)=>s+e.total,0));
  const bate = Math.abs(soma - d.total) < 0.05;
  const dup = compras.find(c=>Math.abs(c.ts - d.ts) < 60000 && Math.abs(Number(c.total) - d.total) < 0.05);
  const opts = state.items.slice().sort(byName);
  const rowHTML = (e,k)=>{
    const q = e.un==="kg" ? `${e.qtd.toLocaleString("pt-BR",{maximumFractionDigits:3})} kg × ${brl(e.preco)}` : `${e.qtd} × ${brl(e.preco)}`;
    return `<div class="scan-row"><span class="sd">${esc(e.desc)}</span>
      <select data-k="${k}"><option value="">➕ Novo item…</option>${opts.map(i=>`<option value="${esc(i.id)}" ${i.id===e.itemId?"selected":""}>${esc(i.name)}</option>`).join("")}</select>
      <span class="st">${brl(e.total)}</span>
      <input class="sn" data-n="${k}" value="${esc(e.nome || e.desc)}" maxlength="80" placeholder="Nome do item novo" ${e.itemId ? "hidden" : ""}>
      <span class="sq">${q}${e.desconto?` · desc. ${brl(e.desconto)}`:""} · <button class="sx" data-rm="${k}">remover</button></span></div>`;
  };
  openSheet(`<h3>Confira a compra</h3>
    <div class="scan-head"><b>${esc(d.loja)}</b>${d.unidade?` · ${esc(d.unidade)}`:""}<br>${fdateL(d.ts)} · ${new Date(d.ts).toLocaleTimeString("pt-BR",{hour:"2-digit",minute:"2-digit"})}<br>${d.itens.length} itens · <b>${brl(d.total)}</b>${d.desconto?` · economia ${brl(d.desconto)}`:""}</div>
    ${dup ? `<div class="warn">⚠️ Parece que essa compra já foi lançada (${esc(dup.loja||"")}, ${fdate(dup.ts)}, ${brl(dup.total)}).</div>` : ""}
    ${bate ? `<div class="ok">✓ A soma dos itens confere com o total do cupom.</div>` : `<div class="warn">⚠️ A soma dos itens (${brl(soma)}) não bate com o total do cupom (${brl(d.total)}). Confira se faltou ou sobrou algum item.</div>`}
    ${d.duvidas.length ? `<div class="warn">Leitura duvidosa: ${d.duvidas.map(esc).join(", ")}</div>` : ""}
    <p class="note" style="margin:6px 0">Cada linha do cupom foi ligada a um item da sua lista. Troque no seletor se algo estiver errado. Item novo? Corrija o nome no campo logo abaixo.</p>
    <div id="scRows">${d.itens.map(rowHTML).join("")}</div>
    <label class="chk"><input type="checkbox" id="scClear" checked> Tirar esses itens da lista de faltando</label>
    <div class="acts"><button class="btn-ghost" id="scCancel">Descartar</button><button class="btn-ok" id="scSave">Salvar compra</button></div>`);
  $("scCancel").onclick = ()=>{ scanData = null; closeSheet(); };
  $("scRows").addEventListener("change", ev=>{
    const sel = ev.target.closest("select[data-k]"); if (!sel) return;
    const e = d.itens[+sel.dataset.k], it = state.items.find(i=>i.id===sel.value);
    if (it){ e.itemId = it.id; e.nome = it.name; e.cat = it.cat; } else e.itemId = null;
    const nm = $("scRows").querySelector(`[data-n="${sel.dataset.k}"]`);
    nm.hidden = !!it; if (!it){ nm.focus(); nm.select(); }
  });
  // item novo: dá para corrigir o nome que a leitura entendeu (ex.: "Vela" → "Vinho verde")
  $("scRows").addEventListener("input", ev=>{
    const nm = ev.target.closest("input[data-n]"); if (!nm) return;
    d.itens[+nm.dataset.n].nome = nm.value;
  });
  $("scRows").addEventListener("click", ev=>{
    const b = ev.target.closest("[data-rm]"); if (!b) return;
    d.itens.splice(+b.dataset.rm, 1); reviewScan();
  });
  $("scSave").onclick = ()=>saveScan($("scClear").checked);
}
async function saveScan(clearNeed){
  const d = scanData; if (!d || !d.itens.length) return;
  const btn = $("scSave"); btn.disabled = true; btn.textContent = "Salvando…";
  const novos = [], mudados = [];
  for (const e of d.itens){
    if (!e.itemId){
      e.nome = cap((e.nome || "").trim() || e.desc);
      const ex = state.items.find(i=>norm(i.name)===norm(e.nome));
      if (ex){ e.itemId = ex.id; e.cat = ex.cat; }
      else { const it = {id:uuid(), name:e.nome, cat:e.cat, need:false, got:false}; state.items.push(it); novos.push(it); e.itemId = it.id; }
    }
    if (clearNeed){ const it = state.items.find(i=>i.id===e.itemId); if (it && (it.need || it.got)){ it.need = false; it.got = false; mudados.push(it); } }
  }
  try{
    const rows = [...novos, ...mudados.filter(m=>!novos.includes(m))].map(toRow);
    if (rows.length){ const r = await sb.from("itens").upsert(rows); if (r.error) throw r.error; }
    const body = { casa_id: casa.id, ts: new Date(d.ts).toISOString(), loja:d.loja, unidade:d.unidade, total:d.total, desconto:d.desconto,
      pagamento:d.pagamento, origem:"foto", criado_por: me.id,
      itens: d.itens.map(e=>({desc:e.desc, itemId:e.itemId, nome:e.nome, qtd:e.qtd, un:e.un, preco:e.preco, desconto:e.desconto, total:e.total, cat:e.cat})) };
    const r2_ = await sb.from("compras").insert(body); if (r2_.error) throw r2_.error;
    logEvent("scan", `${d.loja} · ${brl(d.total)}`);
    scanData = null; closeSheet();
    toast(`Compra salva · ${d.itens.length} itens${novos.length?` · ${novos.length} novo${novos.length>1?"s":""} na lista`:""}`);
    pview = "compras"; await loadCompras(); setTab("precos");
  }catch(e){
    btn.disabled = false; btn.textContent = "Salvar compra";
    toast("Não consegui salvar agora. Tente de novo.");
  }
}

// =====================================================================
//  EVENTOS
// =====================================================================
function setTab(t){
  tab = t; filter = "all"; query = ""; $("addInput").value = ""; updateHint();
  try{ if (location.hash !== "#"+t) history.replaceState(null,"","#"+t); }catch(e){}
  render(); window.scrollTo(0,0);
}
document.querySelectorAll(".tab").forEach(b=>b.onclick=()=>setTab(b.dataset.tab));
window.addEventListener("hashchange", ()=>{ const h = location.hash.slice(1); if (["casa","mercado","precos"].includes(h) && h!==tab) setTab(h); });

$("list").addEventListener("click", async e=>{
  const ed = e.target.closest("[data-edit]");
  if (ed){ e.stopPropagation(); openEdit(ed.dataset.edit); return; }
  const tg = e.target.closest("[data-toggle]");
  if (tg){ const k = tg.dataset.toggle; closed[k] = !closed[k]; LS.set("closed", closed); render(); return; }
  const dc = e.target.closest("[data-delcompra]");
  if (dc){
    const id = dc.dataset.delcompra;
    openSheet(`<h3>Apagar esta compra?</h3><p style="color:var(--muted);margin:0">Os preços dela saem do histórico. Isso não pode ser desfeito.</p>
      <div class="acts"><button class="btn-ghost" id="dNo">Cancelar</button><button class="btn-del" id="dYes">Apagar</button></div>`);
    $("dNo").onclick = closeSheet;
    $("dYes").onclick = async ()=>{ closeSheet(); const r = await sb.from("compras").delete().eq("id", id); if (r.error) toast("Não consegui apagar"); else { compras = compras.filter(c=>c.id!==id); render(); toast("Compra apagada"); } };
    return;
  }
  const sg = e.target.closest("[data-sug]");
  if (sg){ addSuggestion(sg.dataset.sug); return; }
  if (e.target.closest("[data-act=sugall]")){ addAllSuggestions(); return; }
  if (e.target.closest("[data-act=import]")){ openImport(); return; }
  const ch = e.target.closest("[data-cp]");
  if (ch){ ch.parentElement.classList.toggle("open"); return; }
  if (e.target.closest("[data-act=addq]")){ addItem(query); query=""; $("addInput").value=""; updateHint(); render(); return; }
  const it = e.target.closest(".it"); if (it) tapItem(it.dataset.id);
});
$("chips").addEventListener("click", e=>{
  const c = e.target.closest("[data-f]"); if(!c) return;
  if (tab==="precos") pview = c.dataset.f; else filter = c.dataset.f;
  render();
});
$("bottomRow").addEventListener("click", e=>{
  if (e.target.closest("#goBtn")) setTab("mercado");
  else if (e.target.closest("#finishBtn")) finishTrip();
  else if (e.target.closest("#shareBtn")) copyList();
  else if (e.target.closest("#repBtn")) copyReport();
  else if (e.target.closest("#scanBtn")) startScan();
});
const addInput = $("addInput");
$("addForm").addEventListener("submit", e=>{
  e.preventDefault(); const v = addInput.value.trim(); if(!v) return;
  if (tab==="precos"){ addInput.blur(); return; }
  addItem(v); addInput.value = ""; query = ""; updateHint(); render();
});
function updateHint(){
  const v = addInput.value.trim(), h = $("hint");
  if (!v || tab==="precos"){ h.innerHTML = ""; return; }
  const ex = state.items.find(i=>norm(i.name)===norm(v));
  if (ex) h.innerHTML = ex.need ? `<b>${esc(ex.name)}</b> já está na lista` : `Enter marca <b>${esc(ex.name)}</b> como faltando`;
  else { const c = CAT[guessCat(v)]; h.innerHTML = `Novo item → <b>${c.em} ${c.nm}</b>`; }
}
addInput.addEventListener("input", ()=>{ query = addInput.value; updateHint(); render(); });

// ---------- folhas (sheets) ----------
const sheetBg = $("sheetBg"), sheet = $("sheet");
function openSheet(html){ sheet.innerHTML = html; sheetBg.classList.add("show"); }
function closeSheet(){ sheetBg.classList.remove("show"); }
sheetBg.addEventListener("click", e=>{ if(e.target===sheetBg && !scanBusy) closeSheet(); });

function openEdit(id){
  const it = state.items.find(i=>i.id===id); if(!it) return;
  openSheet(`<h3>Editar item</h3>
    <label>Nome</label><input id="eName" value="${esc(it.name)}" maxlength="80">
    <label>Categoria</label>
    <select id="eCat">${CATS.map(c=>`<option value="${c.id}" ${c.id===it.cat?"selected":""}>${c.em} ${c.nm}</option>`).join("")}</select>
    <div class="acts"><button class="btn-del" id="eDel">Excluir</button><button class="btn-ok" id="eSave">Salvar</button></div>`);
  $("eDel").onclick = ()=>{
    closeSheet(); snapshotUndo(); state.items = state.items.filter(i=>i.id!==id); render();
    toast(`"${it.name}" excluído`, true); logEvent("del", it.name);
    dbWrite([id], ()=>sb.from("itens").delete().eq("id", id), ()=>{ state.items.push(it); render(); });
  };
  $("eSave").onclick = ()=>{
    const old = {...it};
    const n = $("eName").value.trim(); if (n) it.name = cap(n);
    it.cat = $("eCat").value; closeSheet(); render();
    if (old.name !== it.name || old.cat !== it.cat){
      logEvent("edit", old.name !== it.name ? `${old.name} → ${it.name}` : it.name);
      dbWrite([id], ()=>sb.from("itens").update({nome:it.name, cat:it.cat}).eq("id", id), ()=>{ Object.assign(it, old); render(); });
    }
  };
}

$("menuBtn").onclick = ()=>{
  openSheet(`<h3>Opções</h3><div class="menu">
    <button id="mTour">❓ Como usar</button>
    <button id="mCasa">👨‍👩‍👧 Família e convite</button>
    <button id="mScan">📷 Lançar cupom fiscal (foto)</button>
    ${papel==="dono" ? `<button id="mHist">🕘 Histórico (só você vê)</button>` : ""}
    <button id="mSug">💡 Sugestões de itens</button>
    <button id="mBulk">📥 Importar lista (Notas, WhatsApp…)</button>
    <button id="mUncheck">↺ Desmarcar o que já peguei</button>
    <button id="mClearNeed">○ Zerar “faltando” (nada falta)</button>
    <button id="mExpand">↕ Expandir / recolher categorias</button>
    ${casas.length>1 ? `<button id="mSwitch">🔁 Trocar de lista</button>` : ""}
    <button id="mNova">🏠 Criar ou entrar em outra lista</button>
    <button id="mInstall">📲 Instalar na tela inicial</button>
    <button class="danger" id="mClearAll">🗑 Apagar todos os itens</button>
    <button class="danger" id="mLogout">↩ Sair da conta (${esc(me.email)})</button>
    </div><div class="acts"><button class="btn-ghost" id="mClose">Fechar</button></div>${credito()}`);
  const on = (id, fn)=>{ const b = $(id); if (b) b.onclick = fn; };
  on("mClose", closeSheet);
  on("mCasa", openCasaSheet);
  on("mTour", ()=>openTour());
  on("mScan", ()=>{ closeSheet(); startScan(); });
  on("mHist", openHistory);
  on("mSug", openSuggestions);
  on("mInstall", ()=>showInstallHelp(true));
  on("mLogout", ()=>{ closeSheet(); logout(); });
  on("mNova", ()=>{ closeSheet(); screenCasa(); });
  on("mSwitch", ()=>{
    openSheet(`<h3>Suas listas</h3><div class="menu">${casas.map(c=>`<button data-casa="${esc(c.id)}">${c.id===casa.id?"✓ ":""}${esc(c.nome)}</button>`).join("")}</div><div class="acts"><button class="btn-ghost" id="swNo">Fechar</button></div>`);
    $("swNo").onclick = closeSheet;
    sheet.querySelectorAll("[data-casa]").forEach(b=>b.onclick=()=>{ closeSheet(); openCasa(casas.find(c=>c.id===b.dataset.casa)); });
  });
  on("mUncheck", ()=>{ closeSheet(); const ids = state.items.filter(i=>i.got).map(i=>i.id); if (!ids.length) return toast("Nada marcado"); bulk(i=>{i.got=false}, ids, {acao:"resetgot"}); toast("Itens desmarcados", true); });
  on("mClearNeed", ()=>{ closeSheet(); const ids = state.items.filter(i=>i.need||i.got).map(i=>i.id); if (!ids.length) return toast("Nada marcado"); bulk(i=>{i.need=false;i.got=false}, ids, {acao:"resetneed"}); toast("Nada faltando agora", true); });
  on("mExpand", ()=>{
    const pre = tab==="casa" ? "" : tab==="precos" ? "p_" : "m_";
    const keys = CATS.map(c=>pre+c.id); const anyOpen = keys.some(k=>!closed[k]);
    keys.forEach(k=>closed[k]=anyOpen); LS.set("closed", closed); closeSheet(); render();
  });
  on("mClearAll", ()=>{
    openSheet(`<h3>Apagar todos os itens?</h3><p style="color:var(--muted);margin:0">Os ${state.items.length} itens da lista serão removidos para todos da casa. Dá pra desfazer logo em seguida.</p>
      <div class="acts"><button class="btn-ghost" id="cNo">Cancelar</button><button class="btn-del" id="cYes">Apagar</button></div>`);
    $("cNo").onclick = closeSheet;
    $("cYes").onclick = async ()=>{
      closeSheet(); snapshotUndo(); const ids = state.items.map(i=>i.id); state.items = []; render();
      toast("Itens apagados", true); logEvent("wipe");
      dbWrite(ids, ()=>sb.from("itens").delete().eq("casa_id", casa.id), null);
    };
  });
  on("mBulk", ()=>{ closeSheet(); openImport(); });
};

// ---------- família e convite ----------
function inviteLink(){ return location.origin + location.pathname + "?convite=" + encodeURIComponent(casa.codigo); }
async function openCasaSheet(){
  await loadMembros();
  const { data: cs } = await sb.from("casas").select("nome,codigo").eq("id", casa.id).single();
  if (cs){ casa.nome = cs.nome; casa.codigo = cs.codigo; }
  const dono = papel==="dono";
  openSheet(`<h3>👨‍👩‍👧 ${esc(casa.nome)}</h3>
    <p style="color:var(--muted);margin:0;font-size:14px">Quem entra com este código vê e edita a mesma lista, em tempo real.</p>
    <div class="code">${esc(casa.codigo)}</div>
    <div class="acts" style="margin-top:6px"><button class="btn-ok" id="kShare">📤 Enviar convite</button></div>
    <label>Seu nome nesta lista</label><input id="kMe" value="${esc(me.nome||"")}" maxlength="40">
    ${dono ? `<label>Nome da lista</label><input id="kNome" value="${esc(casa.nome)}" maxlength="40">` : ""}
    <label>Pessoas (${membros.length})</label>
    <div>${membros.map(m=>`<div class="mem"><span class="av" style="background:${colorFor(m.user_id)}">${esc(initials(m.nome))}</span><span class="nm">${esc(m.nome||"Sem nome")}${m.user_id===me.id?" <small>(você)</small>":""}<br><small>${m.papel==="dono"?"Dono":"Membro"}</small></span>${dono && m.user_id!==me.id ? `<button data-rmuser="${esc(m.user_id)}">Remover</button>` : ""}</div>`).join("")}</div>
    <div class="acts"><button class="btn-ghost" id="kClose">Fechar</button><button class="btn-ok" id="kSave">Salvar</button></div>
    ${dono ? `<button class="link" id="kNewCode">Gerar código novo (o atual para de funcionar)</button><button class="link" id="kDel" style="color:#b42318">Apagar esta lista</button>` : `<button class="link" id="kLeave" style="color:#b42318">Sair desta lista</button>`}`);
  $("kClose").onclick = closeSheet;
  $("kShare").onclick = ()=>shareText(`Entre na nossa lista de mercado no OtaMarket 🛒\n${inviteLink()}\n\nSe pedir, o código é: ${casa.codigo}`, "Convite copiado");
  $("kSave").onclick = async ()=>{
    const nm = $("kMe").value.trim();
    if (nm && nm !== me.nome){ await sb.from("membros").update({nome:nm}).eq("casa_id", casa.id).eq("user_id", me.id); me.nome = nm; }
    if (dono){ const cn = $("kNome").value.trim(); if (cn && cn !== casa.nome){ await sb.from("casas").update({nome:cn}).eq("id", casa.id); casa.nome = cn; } }
    closeSheet(); toast("Salvo"); render();
  };
  sheet.querySelectorAll("[data-rmuser]").forEach(b=>b.onclick=async ()=>{
    const r = await sb.from("membros").delete().eq("casa_id", casa.id).eq("user_id", b.dataset.rmuser);
    if (r.error) toast("Não consegui remover"); else { toast("Pessoa removida"); openCasaSheet(); }
  });
  const nc = $("kNewCode"); if (nc) nc.onclick = async ()=>{
    const r = await sb.rpc("trocar_codigo", { p_casa: casa.id });
    if (r.error) toast("Não consegui trocar o código"); else { casa.codigo = r.data; openCasaSheet(); }
  };
  const dl = $("kDel"); if (dl) dl.onclick = ()=>{
    const outros = membros.length - 1;
    openSheet(`<h3>Apagar “${esc(casa.nome)}”?</h3>
      <p style="margin:0;line-height:1.45">Os itens, as notas e os preços desta lista serão apagados${outros ? ` <b>também para as outras ${outros} pessoa(s)</b> que participam dela` : ""}. <b>Não dá para desfazer.</b></p>
      <div class="acts"><button class="btn-ghost" id="dNo">Cancelar</button><button class="btn-ok" id="dYes" style="background:#b42318">Apagar lista</button></div>`);
    $("dNo").onclick = ()=>openCasaSheet();
    $("dYes").onclick = async ()=>{
      $("dYes").disabled = true;
      const r = await sb.rpc("apagar_casa", { p_casa: casa.id });
      if (r.error){ $("dYes").disabled = false; return toast("Não consegui apagar a lista"); }
      closeSheet(); LS.del("casa"); LS.del("cache."+casa.id);
      if (me){ me.ultimaCasa = null; sb.auth.updateUser({ data: { ultima_casa: null } }).catch(()=>{}); }
      casa = null; toast("Lista apagada"); afterLogin();
    };
  };
  const lv = $("kLeave"); if (lv) lv.onclick = async ()=>{
    const r = await sb.from("membros").delete().eq("casa_id", casa.id).eq("user_id", me.id);
    if (r.error) return toast("Não consegui sair");
    closeSheet(); LS.del("casa"); LS.del("cache."+casa.id); casa = null; afterLogin();
  };
}

// ---------- histórico (dono) ----------
const ACT = { abriu:"abriu a lista", add:"adicionou", need:"marcou como faltando", unneed:"tirou de faltando",
  got:"pegou no mercado", ungot:"desmarcou do carrinho", del:"excluiu", edit:"editou", finish:"finalizou a compra",
  bulk:"adicionou vários itens", resetgot:"desmarcou o carrinho", resetneed:"zerou os itens faltando",
  wipe:"apagou todos os itens", undo:"desfez a última ação", scan:"lançou o cupom" };
let logFilter = "all";
async function openHistory(){
  openSheet(`<h3>🕘 Histórico</h3><div class="chips" id="hChips"></div><div id="hBody"><p style="color:var(--muted)">Carregando…</p></div>
    <div class="acts"><button class="btn-ghost" id="hClose">Fechar</button></div>`);
  $("hClose").onclick = closeSheet;
  const { data, error } = await sb.from("atividade").select("user_id,acao,item,ts").eq("casa_id", casa.id).order("ts", {ascending:false}).limit(400);
  if (error){ $("hBody").innerHTML = `<p style="color:var(--muted)">Não foi possível carregar o histórico agora.</p>`; return; }
  const nomes = Object.fromEntries(membros.map(m=>[m.user_id, m.nome]));
  const draw = ()=>{
    $("hChips").innerHTML = [["all","Tudo"],["changes","Alterações"],["visits","Acessos"]].map(([k,l])=>`<button class="chip ${logFilter===k?"on":""}" data-hf="${k}">${l}</button>`).join("");
    const list = data.filter(e=> logFilter==="all" || (logFilter==="visits" ? e.acao==="abriu" : e.acao!=="abriu"));
    if (!list.length){ $("hBody").innerHTML = `<p style="color:var(--muted)">Nada registrado ainda.</p>`; return; }
    let html = "", last = "";
    const today = dayKey(new Date()), yest = dayKey(new Date(Date.now()-864e5));
    for (const e of list){
      const d = new Date(e.ts), dk = dayKey(d);
      if (dk !== last){ last = dk; html += `<div class="log-day">${dk===today?"Hoje":dk===yest?"Ontem":d.toLocaleDateString("pt-BR",{weekday:"short", day:"2-digit", month:"2-digit"})}</div>`; }
      const nm = e.user_id===me.id ? "Você" : (nomes[e.user_id] || "Ex-membro");
      html += `<div class="log ${e.acao==="abriu"?"visit":""}"><span class="av" style="background:${colorFor(e.user_id)}">${esc(initials(nomes[e.user_id]||"?"))}</span>
        <div class="tx"><b>${esc(nm)}</b> ${esc(ACT[e.acao]||e.acao)} ${e.item?`<b>${esc(e.item)}</b>`:""}</div><div class="tm">${pad(d.getHours())}:${pad(d.getMinutes())}</div></div>`;
    }
    $("hBody").innerHTML = html;
  };
  $("hChips").onclick = e=>{ const c = e.target.closest("[data-hf]"); if(!c) return; logFilter = c.dataset.hf; draw(); };
  draw();
}

// ---------- instalar na tela inicial ----------
let deferredPrompt = null;
window.addEventListener("beforeinstallprompt", e=>{ e.preventDefault(); deferredPrompt = e; installHint(); });
const isStandalone = () => window.matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform==="MacIntel" && navigator.maxTouchPoints>1);
function installHint(){
  const box = $("installBox");
  if (isStandalone() || LS.get("installDismissed", false) || (!deferredPrompt && !isIOS())){ box.innerHTML = ""; return; }
  box.innerHTML = `<div class="install"><span style="font-size:24px">📲</span><span style="flex:1"><b>Instale o app</b>Abre direto da tela inicial, como um app.</span>
    <button id="instGo">Instalar</button><button class="x" id="instX">✕</button></div>`;
  $("instGo").onclick = ()=>showInstallHelp(false);
  $("instX").onclick = ()=>{ LS.set("installDismissed", true); box.innerHTML = ""; };
}
async function showInstallHelp(fromMenu){
  if (deferredPrompt){ closeSheet(); deferredPrompt.prompt(); try{ await deferredPrompt.userChoice; }catch(e){} deferredPrompt = null; installHint(); return; }
  const ios = `<p style="margin:0 0 6px"><b>iPhone</b></p><p style="margin:0;line-height:1.7">1. Abra o app no <b>Safari</b> (no Chrome do iPhone também funciona).<br>2. Toque em <b>Compartilhar</b> (o quadrado com a seta para cima).<br>3. Role e toque em <b>Adicionar à Tela de Início</b>.<br>4. Toque em <b>Adicionar</b>. Pronto: o ícone 🛒 aparece junto com os outros apps.</p>`;
  const andr = `<p style="margin:0 0 6px"><b>Android</b></p><p style="margin:0;line-height:1.7">1. Abra o app no <b>Chrome</b>.<br>2. Toque nos três pontinhos <b>⋮</b> no canto de cima.<br>3. Toque em <b>Instalar app</b> (ou <b>Adicionar à tela inicial</b>).<br>4. Confirme em <b>Instalar</b>.</p>`;
  openSheet(`<h3>📲 Colocar na tela inicial</h3>
    ${isIOS() ? ios : andr}
    <p class="note" style="margin-top:14px">${isIOS() ? "Tem Android? No Chrome: ⋮ → Instalar app." : "Tem iPhone? No Safari: Compartilhar → Adicionar à Tela de Início."} Depois de instalado, o app abre em tela cheia e você continua logado.</p>
    <div class="acts"><button class="btn-ok" id="ihOk">Entendi</button></div>`);
  $("ihOk").onclick = closeSheet; void fromMenu;
}

// ---------- importar lista (Notas do iPhone, WhatsApp, texto) ----------
function limparLinha(l){
  return l
    .replace(/^\s*((\[[ xX✓✔]?\])|[-*•·◦▪▫○●■□☐☑✓✔✗✘►▸–—>]|\d+[.)-])+\s*/u, "")   // marcadores, checklists, numeração
    .replace(/\s+/g, " ").trim();
}
function itensDoTexto(txt){
  const vistos = new Set(), out = [];
  for (const parte of String(txt||"").split(/\r?\n|;|,(?!\d)/)){
    const n = limparLinha(parte);
    if (!n || n.length > 80 || /^(lista|lista de compras|mercado|compras)\s*:?$/i.test(n)) continue;
    const k = norm(n); if (vistos.has(k)) continue; vistos.add(k);
    out.push(cap(n));
  }
  return out;
}
function openImport(){
  openSheet(`<h3>📥 Importar lista</h3>
    <p style="color:var(--muted);margin:0 0 10px;font-size:14px">Copie a lista nas <b>Notas</b>, no <b>WhatsApp</b> ou onde estiver e cole aqui. Um item por linha. Tudo entra como <b>faltando</b>.</p>
    <button class="btn alt" id="iPaste" style="margin:0 0 10px">📋 Colar o que copiei</button>
    <textarea id="bulk" placeholder="Leite&#10;Pão&#10;Detergente"></textarea>
    <p class="note" id="iCount" style="margin:8px 2px 0"></p>
    <div class="acts"><button class="btn-ghost" id="bNo">Cancelar</button><button class="btn-ok" id="bYes" disabled>Importar</button></div>`);
  const ta = $("bulk"), cnt = $("iCount"), ok = $("bYes");
  const upd = ()=>{
    const its = itensDoTexto(ta.value);
    const novos = its.filter(n=>!state.items.some(i=>norm(i.name)===norm(n))).length;
    cnt.innerHTML = its.length ? `<b>${its.length}</b> ite${its.length===1?"m":"ns"} encontrado${its.length===1?"":"s"}${novos<its.length?` · ${its.length-novos} já estava${its.length-novos===1?"":"m"} na lista`:""}` : "";
    ok.disabled = !its.length; ok.textContent = its.length ? `Importar ${its.length}` : "Importar";
  };
  ta.addEventListener("input", upd);
  $("iPaste").onclick = async ()=>{
    try{ const t = await navigator.clipboard.readText(); if (t){ ta.value = t; upd(); } else toast("Nada copiado ainda"); }
    catch(e){ ta.focus(); toast("Toque e segure no campo e escolha Colar"); }
  };
  $("bNo").onclick = closeSheet;
  ok.onclick = ()=>{
    const nomes = itensDoTexto(ta.value);
    const rows = []; let n = 0;
    for (const name of nomes){
      const ex = state.items.find(i=>norm(i.name)===norm(name));
      if (ex){ ex.need=true; ex.got=false; if (!rows.includes(ex)) rows.push(ex); }
      else { const it = {id:uuid(), name, cat:guessCat(name), need:true, got:false}; state.items.push(it); rows.push(it); n++; }
    }
    closeSheet(); render();
    toast(`${nomes.length} ite${nomes.length===1?"m":"ns"} importado${nomes.length===1?"":"s"}${n<nomes.length?` (${n} novo${n===1?"":"s"})`:""}`);
    if (rows.length){ logEvent("bulk", `(${nomes.length} importados)`); dbWrite(rows.map(r=>r.id), ()=>sb.from("itens").upsert(rows.map(toRow)), null); }
  };
}

// ---------- tour de boas-vindas ----------
const TOUR = [
  { em:"🏠", t:"Em casa", d:"Toque no que <b>acabou ou está acabando</b>. O item fica verde com a etiqueta <b>Falta</b>.",
    demo:`<div class="tdemo"><div class="it need"><span class="box" style="background:var(--green);border-color:var(--green)">${'<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>'}</span><span class="name">Leite</span><span class="tag">Falta</span></div><div class="it off"><span class="box"></span><span class="name">Arroz</span></div></div>` },
  { em:"🛒", t:"No mercado", d:"A aba <b>Mercado</b> mostra só o que falta. Vá riscando o que pegou e, no fim, toque em <b>Finalizar compra</b>. O que não achou continua na lista.",
    demo:`<div class="tdemo"><div class="it done"><span class="box" style="background:var(--green);border-color:var(--green)">${'<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>'}</span><span class="name" style="color:var(--done);text-decoration:line-through">Leite</span></div><div class="it"><span class="box"></span><span class="name">Café</span></div></div>` },
  { em:"📷", t:"Preços pelo cupom", d:"Depois da compra, tire uma <b>foto do cupom fiscal</b>. O app lê os itens e preços sozinho e mostra na aba <b>Preços</b> o que subiu e o que caiu.",
    demo:`<div class="tdemo"><div class="pr"><div class="l"><div class="nm2">Café</div><div class="meta">Último preço</div></div><div class="r"><div class="val">R$ 18,90<small>/un</small></div><span class="var up">▲ 8%</span></div></div></div>` },
  { em:"👨‍👩‍👧", t:"Lista da família", d:"No menu <b>⋯ → Família e convite</b>, mande o convite pelo WhatsApp. Quem entrar vê e edita a mesma lista, <b>em tempo real</b>.",
    demo:`<div class="tdemo" style="text-align:center;padding:14px"><div class="code" style="margin:0;font-size:22px">K7M2QX</div><div class="note" style="margin:6px 0 0">código de convite</div></div>` },
];
let tourNao = true;
function openTour(i=0){
  const s = TOUR[i], last = i === TOUR.length-1;
  openSheet(`<div class="tour">
      <div class="tour-em">${s.em}</div>
      <h3 style="text-align:center;margin:4px 0 8px">${s.t}</h3>
      <p class="tour-d">${s.d}</p>
      ${s.demo}
      <div class="tour-dots">${TOUR.map((_,k)=>`<span class="${k===i?"on":""}"></span>`).join("")}</div>
    </div>
    <label class="tour-nao"><input type="checkbox" id="tNao" ${tourNao?"checked":""}> Não mostrar novamente</label>
    <div class="acts">${last ? "" : `<button class="btn-ghost" id="tSkip">Pular</button>`}<button class="btn-ok" id="tNext">${last ? "Começar" : "Próximo"}</button></div>`);
  $("tNao").onchange = e=>{ tourNao = e.target.checked; };
  const fim = ()=>{
    closeSheet();
    if (!me || !tourNao) return;
    LS.set("tour."+me.id, true);
    if (!me.tourVisto){ me.tourVisto = true; sb.auth.updateUser({ data: { tour_visto: true } }).catch(()=>{}); }
  };
  const sk = $("tSkip"); if (sk) sk.onclick = fim;
  $("tNext").onclick = ()=> last ? fim() : openTour(i+1);
}

// ---------- toast ----------
let toastT = null;
function toast(msg, withUndo){
  const t = $("toast");
  $("toastMsg").textContent = msg;
  $("toastBtn").style.display = withUndo ? "" : "none";
  t.classList.add("show"); clearTimeout(toastT); toastT = setTimeout(()=>t.classList.remove("show"), withUndo ? 2500 : 1800);
}
$("toastBtn").onclick = ()=>{ $("toast").classList.remove("show"); undo(); };

// ---------- selo "Powered by Netlify": abre espaço para ele não cobrir os botões ----------
function ajustarSelo(){
  const f = document.getElementById("nl-badge-frame");
  const cs = f ? getComputedStyle(f) : null;
  const vis = !!f && cs.display !== "none" && cs.visibility !== "hidden" && f.getBoundingClientRect().height > 0;
  // espaço a reservar = do pé da tela até o topo do selo, mais uma folga
  const h = vis ? Math.max(0, Math.ceil(window.innerHeight - f.getBoundingClientRect().top) + 10) : 0;
  document.documentElement.style.setProperty("--selo", h + "px");
}
new MutationObserver(ajustarSelo).observe(document.body, { childList: true, subtree: false, attributes: true, attributeFilter: ["style","class"] });
window.addEventListener("resize", ajustarSelo);
setTimeout(ajustarSelo, 1500); setTimeout(ajustarSelo, 4000);

// =====================================================================
//  INÍCIO
// =====================================================================
if ("serviceWorker" in navigator && location.protocol === "https:"){
  navigator.serviceWorker.register("sw.js").catch(()=>{});
}
(async function start(){
  if (!sb){ screenSetup(); return; }
  let recovering = /type=recovery/.test(location.hash);
  sb.auth.onAuthStateChange((event, s)=>{
    // (não chamar o Supabase direto aqui dentro: adiar com setTimeout evita travar o login)
    if (event === "PASSWORD_RECOVERY"){ recovering = true; setTimeout(screenNewPassword, 0); return; }
    if (event === "SIGNED_IN" && !session && !recovering){ session = s; setTimeout(afterLogin, 0); }
    if (event === "SIGNED_OUT"){ session = null; }
    session = s;
  });
  const { data: { session: s } } = await sb.auth.getSession();
  if (recovering) return;
  session = s;
  if (s) afterLogin(); else screenLogin(LS.get("convite","") ? "criar" : "entrar");
})();
