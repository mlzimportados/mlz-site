// Camada de dados MLZ — fala com o Supabase.
// A chave abaixo é PÚBLICA (anon): ela só lê o catálogo. Vendas, clientes e
// custos ficam protegidos por login de admin (regras no próprio banco).
const MLZ_SUPABASE_URL = 'https://qcjvxxzkpvydwawkpbrq.supabase.co';
const MLZ_SUPABASE_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InFjanZ4eHprcHZ5ZHdhd2twYnJxIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTQxODg4NjAsImV4cCI6MjEwOTc2NDg2MH0.8K8M7LmjbK9qMqbndj_Skt7oe1aGQzAtNREHPf0gsIg';

// pagamento online (função no servidor que fala com a InfinitePay)
// token = sessão da conta do cliente (opcional): liga o pedido à conta dele
async function mlzPagamento(body, token) {
  if (window.MLZ_MOCK && window.MLZ_MOCK.pagamento) return window.MLZ_MOCK.pagamento(body, token);
  const r = await fetch(MLZ_SUPABASE_URL + '/functions/v1/pagamento', { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: MLZ_SUPABASE_KEY, Authorization: 'Bearer ' + (token || MLZ_SUPABASE_KEY) }, body: JSON.stringify(body) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.erro || 'Não foi possível iniciar o pagamento.');
  return d;
}
// Foto sem fundo (PNG/WebP com transparência): corta as margens vazias antes de enviar,
// para o produto aparecer no mesmo tamanho dos outros no site. Fotos com fundo vão como estão.
async function mlzCortarMargens(file) {
  if (!/^image\/(png|webp)$/.test(file.type)) return file;
  try {
    const bmp = await createImageBitmap(file), W = bmp.width, H = bmp.height;
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    const cx = cv.getContext('2d'); cx.drawImage(bmp, 0, 0);
    const px = cx.getImageData(0, 0, W, H).data;
    let x0 = W, y0 = H, x1 = -1, y1 = -1;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (px[(y * W + x) * 4 + 3] > 8) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    if (x1 < 0) return file;
    const pad = Math.round(Math.max(W, H) * 0.006);
    x0 = Math.max(0, x0 - pad); y0 = Math.max(0, y0 - pad); x1 = Math.min(W - 1, x1 + pad); y1 = Math.min(H - 1, y1 + pad);
    const w = x1 - x0 + 1, h = y1 - y0 + 1;
    if (w * h > W * H * 0.94) return file; // já está bem cortada
    const out = document.createElement('canvas'); out.width = w; out.height = h;
    out.getContext('2d').drawImage(cv, x0, y0, w, h, 0, 0, w, h);
    const blob = await new Promise(r => out.toBlob(r, 'image/webp', 0.95));
    if (!blob || blob.type !== 'image/webp') return file;
    return new File([blob], file.name.replace(/\.\w+$/, '') + '.webp', { type: 'image/webp' });
  } catch (e) { return file; }
}
const PROD_PUBLICO = 'id,nome,marca,categoria_id,tipo,descricao,familia,genero,preco,preco_promo,estoque,imagem,ativo,destaque,oculto';

// criarApi({ conta: true }) = páginas da loja: login do CLIENTE, separado do login do painel admin
function criarApi(opts = {}) {
  if (window.MLZ_MOCK) return window.MLZ_MOCK;
  const sb = window.supabase.createClient(MLZ_SUPABASE_URL, MLZ_SUPABASE_KEY, opts.conta ? { auth: { storageKey: 'mlz-conta-cliente' } } : {});
  const ok = ({ data, error }) => { if (error) throw new Error(error.message); return data; };
  return {
    sb,
    // público
    config: async () => Object.fromEntries(ok(await sb.from('config').select('chave,valor')).map(r => [r.chave, r.valor])),
    categorias: async () => ok(await sb.from('categorias').select('id,nome,ordem').order('ordem')),
    produtosPublicos: async () => ok(await sb.from('produtos').select(PROD_PUBLICO).eq('ativo', true).order('destaque', { ascending: false }).order('nome')),
    // auth
    sessao: async () => (await sb.auth.getSession()).data.session,
    entrar: async (email, senha) => ok(await sb.auth.signInWithPassword({ email, password: senha })),
    sair: async () => sb.auth.signOut(),
    trocarEmail: async (email) => ok(await sb.auth.updateUser({ email }, { emailRedirectTo: location.origin + '/conta.html#dados' })),
    trocarSenha: async (senha) => ok(await sb.auth.updateUser({ password: senha })),
    souAdmin: async () => { const s = (await sb.auth.getSession()).data.session; if (!s) return false; return ok(await sb.from('admins').select('user_id').eq('user_id', s.user.id)).length > 0; },
    // conta do cliente (loja)
    cadastrar: async (email, senha, nome, extra) => ok(await sb.auth.signUp({ email, password: senha, options: { data: { nome, ...(extra || {}) }, emailRedirectTo: location.origin + '/conta.html' } })),
    indicacaoValida: async (cod) => ok(await sb.rpc('indicacao_valida', { p_codigo: cod })),
    cpfLivre: async (cpf) => ok(await sb.rpc('cpf_livre', { p_cpf: cpf })),
    ligarHistorico: async () => ok(await sb.rpc('ligar_meu_historico')),
    meuPainelIndicacao: async () => ok(await sb.rpc('meu_painel_indicacao')),
    salvarCpf: async (cpf, telefone) => ok(await sb.rpc('salvar_meu_cpf', { p_cpf: cpf, p_telefone: telefone || null })),
    recuperarSenha: async (email) => ok(await sb.auth.resetPasswordForEmail(email, { redirectTo: location.origin + '/conta.html' })),
    aoMudarLogin: (cb) => sb.auth.onAuthStateChange((ev, s) => cb(ev, s)),
    minhaConta: async () => ok(await sb.rpc('minha_conta')),
    salvarEnderecos: async (lista) => ok(await sb.rpc('salvar_meus_enderecos', { p_lista: lista })),
    salvarConta: async (nome, telefone, endereco) => ok(await sb.rpc('salvar_minha_conta', { p_nome: nome, p_telefone: telefone, p_endereco: endereco })),
    // admin
    produtos: async () => ok(await sb.rpc('admin_produtos')),
    salvarProduto: async (p) => { const { id, ...d } = p; const r = id ? ok(await sb.from('produtos').update(d).eq('id', id).select('id').single()) : ok(await sb.from('produtos').insert(d).select('id').single()); return { ...d, id: r.id }; },
    vincularConta: async (clienteId, email) => ok(await sb.rpc('vincular_conta', { p_cliente_id: clienteId, p_email: email || '' })),
    excluirProduto: async (id) => ok(await sb.from('produtos').delete().eq('id', id)),
    enviarFoto: async (file) => {
      file = await mlzCortarMargens(file);
      const ext = (file.name.split('.').pop() || 'jpg').toLowerCase();
      const caminho = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
      ok(await sb.storage.from('produtos').upload(caminho, file, { upsert: false, contentType: file.type }));
      return sb.storage.from('produtos').getPublicUrl(caminho).data.publicUrl;
    },
    clientes: async () => ok(await sb.from('clientes').select('*').order('nome')),
    salvarCliente: async (c) => { const { id, ...d } = c; return id ? ok(await sb.from('clientes').update(d).eq('id', id).select().single()) : ok(await sb.from('clientes').insert(d).select().single()); },
    excluirCliente: async (id) => ok(await sb.from('clientes').delete().eq('id', id)),
    vendas: async () => ok(await sb.from('vendas').select('*, venda_itens(*), parcelas(*)').order('data', { ascending: false }).order('id', { ascending: false })),
    registrarVenda: async (v) => ok(await sb.rpc('registrar_venda', v)),
    excluirPedido: async (id) => ok(await sb.from('pedidos').delete().eq('id', id)),
    excluirVenda: async (id) => ok(await sb.from('vendas').delete().eq('id', id)),
    marcarParcela: async (id, pagoEm) => ok(await sb.from('parcelas').update({ pago_em: pagoEm }).eq('id', id)),
    salvarEntrega: async (id, d) => ok(await sb.from('vendas').update(d).eq('id', id)),
    salvarParcela: async ({ id, ...d }) => ok(await sb.from('parcelas').update(d).eq('id', id)),
    pedidos: async () => ok(await sb.from('pedidos').select('*').order('criado_em', { ascending: false }).limit(50)),
    salvarConfig: async (obj) => ok(await sb.from('config').upsert(Object.entries(obj).map(([chave, valor]) => ({ chave, valor })))),
    investidores: async () => ok(await sb.from('investidores').select('*, aportes(*), repasses(*), lotes(*)').order('nome')),
    salvarInvestidor: async (x) => { const { id, ...d } = x; return id ? ok(await sb.from('investidores').update(d).eq('id', id).select().single()) : ok(await sb.from('investidores').insert(d).select().single()); },
    indicadores: async () => ok(await sb.from('indicadores').select('*').order('nome')),
    indicacoes: async () => ok(await sb.from('pedidos').select('id, nome, itens, total, pago_em, criado_em, ref_id, ref_codigo, comissao_paga_em').eq('status', 'pago').not('ref_id', 'is', null).order('pago_em', { ascending: false })),
    excluirIndicador: async (id) => ok(await sb.from('indicadores').delete().eq('id', id)),
    salvarIndicador: async (x) => { const { id, ...d } = x; return id ? ok(await sb.from('indicadores').update(d).eq('id', id).select().single()) : ok(await sb.from('indicadores').insert(d).select().single()); },
    pagarComissao: async (ids) => ok(await sb.from('pedidos').update({ comissao_paga_em: new Date().toISOString() }).in('id', ids)),
    excluirInvestidor: async (id) => ok(await sb.from('investidores').delete().eq('id', id)),
    salvarAporte: async (x) => ok(await sb.from('aportes').insert(x)),
    excluirAporte: async (id) => ok(await sb.from('aportes').delete().eq('id', id)),
    salvarRepasse: async (x) => ok(await sb.from('repasses').insert(x)),
    excluirRepasse: async (id) => ok(await sb.from('repasses').delete().eq('id', id)),
    salvarLote: async (x) => ok(await sb.from('lotes').insert(x)),
    compras: async () => ok(await sb.from('compras').select('*, lotes(*)').order('data', { ascending: false })),
    salvarCompra: async (p) => ok(await sb.rpc('salvar_compra', { p })),
    atualizarCompra: async (p) => ok(await sb.rpc('atualizar_compra', { p })),
    excluirCompra: async (id) => { ok(await sb.from('lotes').delete().eq('compra_id', id)); return ok(await sb.from('compras').delete().eq('id', id)); },
    caixaMov: async () => ok(await sb.from('caixa_movimentos').select('*').order('data', { ascending: false }).order('id', { ascending: false })),
    salvarCaixaMov: async (x) => ok(await sb.from('caixa_movimentos').insert(x)),
    excluirCaixaMov: async (id) => ok(await sb.from('caixa_movimentos').delete().eq('id', id)),
    consignados: async () => ok(await sb.from('consignados').select('*, consignado_mov(*)').order('nome')),
    salvarConsignado: async (x) => { const { id, ...d } = x; return id ? ok(await sb.from('consignados').update(d).eq('id', id)) : ok(await sb.from('consignados').insert(d)); },
    excluirConsignado: async (id) => ok(await sb.from('consignados').delete().eq('id', id)),
    salvarConsigMov: async (rows) => ok(await sb.from('consignado_mov').insert(rows)),
    excluirConsigMov: async (id) => ok(await sb.from('consignado_mov').delete().eq('id', id)),
    atualizarVenda: async (id, d) => ok(await sb.from('vendas').update(d).eq('id', id)),
    gastos: async () => ok(await sb.from('gastos').select('*').order('data', { ascending: false }).order('id', { ascending: false })),
    salvarGasto: async (x) => { const { id, ...d } = x; return id ? ok(await sb.from('gastos').update(d).eq('id', id)) : ok(await sb.from('gastos').insert(d)); },
    excluirGasto: async (id) => ok(await sb.from('gastos').delete().eq('id', id)),
    fechamentos: async () => ok(await sb.from('fechamentos').select('*').order('mes', { ascending: false })),
    fecharMes: async (mes, dados) => ok(await sb.rpc('fechar_mes', { p_mes: mes, p_dados: dados })),
    reabrirMes: async (mes) => ok(await sb.rpc('reabrir_mes', { p_mes: mes })),
    excluirLote: async (id) => ok(await sb.from('lotes').delete().eq('id', id)),
    salvarCategoria: async (c) => { const { id, ...d } = c; return id ? ok(await sb.from('categorias').update(d).eq('id', id)) : ok(await sb.from('categorias').insert(d)); },
    excluirCategoria: async (id) => ok(await sb.from('categorias').delete().eq('id', id)),
  };
}

const brl = (v) => (Number(v) || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const soDigitos = (s) => String(s || '').replace(/\D/g, '');
const hojeISO = () => { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 10); };
const dataBR = (iso) => iso ? iso.slice(0, 10).split('-').reverse().join('/') : '';
