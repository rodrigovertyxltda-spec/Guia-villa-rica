// Lojas e profissionais perto de você (pedido do dono, 19/12/2026: "igual iFood"). Regras puras, sem tela, sem banco,
// sem rede (rodam também no Node):
// - a distância em linha reta (haversine, js/nucleo/ponto.js) quando os dois lados têm coordenadas; sem coordenadas,
//   compara a cidade (mesma cidade / outra cidade);
// - loja: aberta agora / fecha às HH (pelo horário de cada dia), entrega no seu bairro ou fora da área (raio em km,
//   lista de bairros ou a cidade toda), retira na loja, prazo e taxa em texto; os itens da loja NÃO têm preço;
// - profissional: o raio de atendimento de cada serviço (com o padrão sugerido por profissão), "atende online", a agenda
//   (dias da semana, turnos, dias ocupados) e a próxima data livre;
// - as mensagens prontas do WhatsApp (pedido de orçamento): só bairro e cidade, nunca o endereço completo;
// - o pedido de orçamento e as etapas dele até o "Recebi" (loja) ou o "Concluído" com nota (profissional).
//   O PAGAMENTO É COMBINADO DIRETO COM A LOJA OU O PROFISSIONAL, FORA DO APP: o app só registra a etapa (regra do dono:
//   nada de Pix, cartão ou Tijolos no meio até o app rodar 100%). O preço só aparece na RESPOSTA da loja/profissional.
// O contrato do servidor (levar pedido e resposta de um aparelho ao outro) está em docs/loja-servidor.md.

import { distanciaEmMetros, coordenadaValida } from './ponto.js';
import { somarDias, diaDaSemana, formatarDiaCurto, NOMES_DOS_DIAS } from './datas.js';

/** As categorias das lojas (os filtros da lista). */
export const CATEGORIAS_DE_LOJA = Object.freeze([
  Object.freeze({ id: 'basico', nome: 'Básico', sub: 'cimento, areia, tijolo' }),
  Object.freeze({ id: 'hidraulica', nome: 'Hidráulica', sub: 'cano, registro, conexão' }),
  Object.freeze({ id: 'eletrica', nome: 'Elétrica', sub: 'fio, disjuntor, tomada' }),
  Object.freeze({ id: 'acabamento', nome: 'Acabamento', sub: 'piso, argamassa, rejunte' }),
  Object.freeze({ id: 'tintas', nome: 'Tintas', sub: 'tinta, massa, rolo' }),
  Object.freeze({ id: 'ferragens', nome: 'Ferragens', sub: 'parafuso, prego, dobradiça' }),
  Object.freeze({ id: 'madeira', nome: 'Madeira e telhado', sub: 'telha, caibro, ripa' }),
]);
const IDS_DE_CATEGORIA = new Set(CATEGORIAS_DE_LOJA.map((c) => c.id));

export function nomeDaCategoria(id) {
  const c = CATEGORIAS_DE_LOJA.find((x) => x.id === id);
  return c ? c.nome : '';
}

/** As ordens da lista de lojas. */
export const ORDENS_DE_LOJA = Object.freeze([
  Object.freeze({ id: 'perto', nome: 'Perto primeiro' }),
  Object.freeze({ id: 'hoje', nome: 'Entrega hoje' }),
  Object.freeze({ id: 'aberta', nome: 'Aberta agora' }),
]);

/** Texto sem acento, minúsculo e com um espaço só (para comparar cidade, bairro e nome). */
export function simples(texto) {
  return String(texto ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

// ───────────────────────── onde a pessoa está ─────────────────────────

/** O ponto {lat, lng} de um lugar, ou null. */
export function pontoDe(lugar) {
  if (!lugar || lugar.lat === null || lugar.lat === undefined || lugar.lat === '' || lugar.lng === null || lugar.lng === undefined || lugar.lng === '') return null;
  const p = { lat: Number(lugar.lat), lng: Number(lugar.lng) };
  return coordenadaValida(p) ? p : null;
}

/** "800 m", "2,4 km", "35 km". */
export function textoDaDistancia(km) {
  if (!Number.isFinite(km)) return '';
  if (km < 1) return `${Math.max(100, Math.round(km * 10) * 100)} m`;
  if (km < 10) return `${String(Math.round(km * 10) / 10).replace('.', ',')} km`;
  return `${Math.round(km)} km`;
}

/**
 * Onde fica um em relação ao outro: { km, mesmaCidade, texto }. km só quando os dois têm coordenadas; sem elas, a
 * cidade decide ("na sua cidade" ou "em <cidade>"); sem cidade de um dos lados, texto vazio.
 */
export function distancia(onde, lugar) {
  const a = pontoDe(onde);
  const b = pontoDe(lugar);
  const temCidade = Boolean(onde && simples(onde.cidade) && lugar && simples(lugar.cidade));
  const mesmaCidade = temCidade ? simples(onde.cidade) === simples(lugar.cidade) && (!onde.uf || !lugar.uf || onde.uf === lugar.uf) : null;
  if (a && b) {
    const km = Math.round(distanciaEmMetros(a, b) / 100) / 10;
    return { km, mesmaCidade, texto: textoDaDistancia(km) };
  }
  if (mesmaCidade === null) return { km: null, mesmaCidade: null, texto: '' };
  return { km: null, mesmaCidade, texto: mesmaCidade ? 'na sua cidade' : `em ${lugar.cidade}` };
}

/** A pessoa já disse onde está (cidade ou coordenadas)? */
export function temLugar(onde) {
  return Boolean(onde && (simples(onde.cidade) || pontoDe(onde)));
}

// ───────────────────────── loja: horário ─────────────────────────

function minutos(hhmm) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(hhmm || ''));
  if (!m) return null;
  const h = Number(m[1]);
  const mi = Number(m[2]);
  return h <= 24 && mi < 60 ? h * 60 + mi : null;
}

/** Um dia do horário é válido? null (fechado) ou ['07:00', '18:00']. */
export function diaDoHorarioValido(d) {
  if (d === null) return true;
  return Array.isArray(d) && d.length === 2 && minutos(d[0]) !== null && minutos(d[1]) !== null && minutos(d[0]) < minutos(d[1]);
}

/** "7h", "7h30". */
export function horaCurta(hhmm) {
  const m = minutos(hhmm);
  if (m === null) return '';
  const h = Math.floor(m / 60);
  const mi = m % 60;
  return mi ? `${h}h${String(mi).padStart(2, '0')}` : `${h}h`;
}

/**
 * A loja está aberta agora? { aberta, texto } — "Aberta · fecha às 18h", "Fechada · abre amanhã às 7h".
 * Sem horário cadastrado: { aberta: null, texto: '' }.
 * @param {(null|[string,string])[]} horario 7 dias, de domingo (0) a sábado (6)
 * @param {{diaDaSemana: number, hora: number, minuto: number}} agora
 */
export function situacaoDoHorario(horario, agora) {
  if (!Array.isArray(horario) || horario.length !== 7 || !horario.some((d) => d && diaDoHorarioValido(d))) return { aberta: null, texto: '' };
  const hoje = horario[agora.diaDaSemana];
  const m = agora.hora * 60 + agora.minuto;
  if (hoje && diaDoHorarioValido(hoje) && m >= minutos(hoje[0]) && m < minutos(hoje[1])) {
    return { aberta: true, texto: `Aberta · fecha às ${horaCurta(hoje[1])}` };
  }
  if (hoje && diaDoHorarioValido(hoje) && m < minutos(hoje[0])) return { aberta: false, texto: `Fechada · abre hoje às ${horaCurta(hoje[0])}` };
  for (let i = 1; i <= 7; i += 1) {
    const d = (agora.diaDaSemana + i) % 7;
    const h = horario[d];
    if (h && diaDoHorarioValido(h)) return { aberta: false, texto: `Fechada · abre ${i === 1 ? 'amanhã' : NOMES_DOS_DIAS[d]} às ${horaCurta(h[0])}` };
  }
  return { aberta: false, texto: 'Fechada' };
}

const DIAS_CURTOS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];

/** O horário em linhas curtas: "seg a sex 7h–18h", "sáb 7h–12h", "dom fechada". */
export function linhasDoHorario(horario) {
  if (!Array.isArray(horario) || horario.length !== 7) return [];
  const ordem = [1, 2, 3, 4, 5, 6, 0];
  const texto = (h) => (h && diaDoHorarioValido(h) ? `${horaCurta(h[0])}–${horaCurta(h[1])}` : 'fechada');
  const grupos = [];
  for (const d of ordem) {
    const t = texto(horario[d]);
    const ultimo = grupos[grupos.length - 1];
    if (ultimo && ultimo.t === t) ultimo.ate = d;
    else grupos.push({ de: d, ate: d, t });
  }
  return grupos.map((g) => `${g.de === g.ate ? DIAS_CURTOS[g.de] : `${DIAS_CURTOS[g.de]} a ${DIAS_CURTOS[g.ate]}`} ${g.t}`);
}

// ───────────────────────── loja: entrega ─────────────────────────

/**
 * A loja entrega onde a pessoa está? { entrega: true|false|null, texto }.
 * - sem entrega cadastrada: false, "Só retira na loja";
 * - bairros: o bairro da pessoa está na lista;
 * - cidade toda: a mesma cidade (ou até 30 km com coordenadas);
 * - raio: a distância em linha reta ≤ raio; sem coordenadas, a mesma cidade fica "pergunte à loja" (null).
 */
export function entregaNoLocal(loja, onde) {
  const e = loja && loja.entrega;
  if (!e || (!e.cidadeToda && !(Number(e.raioKm) > 0) && !(Array.isArray(e.bairros) && e.bairros.length))) {
    return { entrega: false, texto: 'Só retira na loja' };
  }
  if (!temLugar(onde)) return { entrega: null, texto: 'Diga onde você está' };
  const d = distancia(onde, loja);
  const bairro = simples(onde.bairro);
  if (Array.isArray(e.bairros) && e.bairros.length && d.mesmaCidade !== false && bairro && e.bairros.some((b) => simples(b) === bairro)) {
    return { entrega: true, texto: 'Entrega no seu bairro' };
  }
  if (e.cidadeToda && (d.mesmaCidade === true || (d.km !== null && d.km <= 30))) return { entrega: true, texto: 'Entrega no seu bairro' };
  if (Number(e.raioKm) > 0) {
    if (d.km !== null) return d.km <= Number(e.raioKm) ? { entrega: true, texto: 'Entrega no seu bairro' } : { entrega: false, texto: 'Fora da área de entrega' };
    if (d.mesmaCidade === true) return { entrega: null, texto: 'Entrega na cidade: pergunte pelo seu bairro' };
  }
  if (Array.isArray(e.bairros) && e.bairros.length && d.mesmaCidade !== false && !bairro) return { entrega: null, texto: 'Entrega em alguns bairros' };
  return { entrega: false, texto: 'Fora da área de entrega' };
}

/** A área de entrega da loja em uma linha ("até 10 km", "a cidade toda", "Setor Sul, Centro"). */
export function textoDaArea(loja) {
  const e = loja && loja.entrega;
  if (!e) return 'não entrega';
  const partes = [];
  if (e.cidadeToda) partes.push('a cidade toda');
  if (Number(e.raioKm) > 0) partes.push(`até ${String(e.raioKm).replace('.', ',')} km`);
  if (Array.isArray(e.bairros) && e.bairros.length) partes.push(e.bairros.join(', '));
  return partes.join(' · ') || 'não entrega';
}

/** A loja entrega no mesmo dia? (o prazo cadastrado diz "hoje") */
export function entregaHoje(loja) {
  return /\bhoje\b|mesmo dia/.test(simples(loja && loja.prazo));
}

/** "Taxa de entrega: a combinar". Nunca um valor obrigatório: o texto da loja, ou "a combinar". */
export function textoDaTaxa(loja) {
  const t = String((loja && loja.taxa) || '').trim();
  return `Taxa de entrega: ${t || 'a combinar'}`;
}

/**
 * Ordena e filtra as lojas: categoria (ou todas) e a ordem ('perto', 'hoje', 'aberta'). Cada loja volta com
 * { loja, dist, entrega, horario } já calculados.
 */
export function lojasEmOrdem(lojas, { onde = null, categoria = '', ordem = 'perto', agora } = {}) {
  const lista = (lojas || [])
    .filter((l) => l && (!categoria || (Array.isArray(l.categorias) && l.categorias.includes(categoria))))
    .map((loja) => ({ loja, dist: distancia(onde, loja), entrega: entregaNoLocal(loja, onde), horario: situacaoDoHorario(loja.horario, agora) }));
  const perto = (x) => (x.dist.km !== null ? x.dist.km : x.dist.mesmaCidade === true ? 5 : x.dist.mesmaCidade === false ? 5000 : 1000);
  const hoje = (x) => Number(entregaHoje(x.loja) && x.entrega.entrega !== false);
  const aberta = (x) => Number(x.horario.aberta === true);
  const comparar = {
    hoje: (a, b) => hoje(b) - hoje(a) || perto(a) - perto(b),
    aberta: (a, b) => aberta(b) - aberta(a) || perto(a) - perto(b),
  }[ordem] || ((a, b) => perto(a) - perto(b));
  return lista.sort(comparar);
}

// ───────────────────────── loja: cadastro e itens (sem preço) ─────────────────────────

export const LIMITE_DE_ITENS_DA_LOJA = 300;

const PALAVRAS = Object.freeze([
  ['hidraulica', ['cano', 'tubo', 'pvc', 'registro', 'joelho', 'torneira', 'caixa d', 'sifao', 'conexao', 'veda rosca', 'valvula', 'ralo', 'boia']],
  ['eletrica', ['fio', 'cabo', 'disjuntor', 'tomada', 'interruptor', 'lampada', 'eletroduto', 'quadro', 'conduite', 'fita isolante', 'caixa de luz']],
  ['tintas', ['tinta', 'massa corrida', 'selador', 'textura', 'verniz', 'esmalte', 'rolo', 'pincel', 'lixa', 'fita crepe']],
  ['acabamento', ['piso', 'porcelanato', 'azulejo', 'revestimento', 'rejunte', 'argamassa', 'rodape', 'gesso']],
  ['madeira', ['telha', 'caibro', 'ripa', 'viga', 'tabua', 'madeira', 'cumeeira', 'compensado', 'pinus']],
  ['ferragens', ['parafuso', 'bucha', 'prego', 'arame', 'dobradica', 'cadeado', 'fechadura', 'disco de corte', 'eletrodo', 'metalon', 'barra chata', 'broca']],
]);

/** A categoria pelo nome do item (o padrão é Básico). */
export function adivinharCategoria(nome) {
  const t = ` ${simples(nome)} `;
  for (const [id, palavras] of PALAVRAS) if (palavras.some((p) => t.includes(` ${p}`))) return id;
  return 'basico';
}

/** Confere um item da loja: nome, unidade, categoria, observação e foto opcional (pequena). Nunca preço. */
export function validarItemDaLoja(bruto) {
  const b = bruto || {};
  const nome = String(b.nome || '').replace(/\s+/g, ' ').trim().slice(0, 100);
  if (nome.length < 2) return { ok: false, erro: 'Escreva o nome do item.' };
  const unidade = String(b.unidade || '').trim().slice(0, 20) || 'un';
  const categoria = IDS_DE_CATEGORIA.has(b.categoria) ? b.categoria : adivinharCategoria(nome);
  const obs = String(b.obs || '').replace(/\s+/g, ' ').trim().slice(0, 140);
  const foto = typeof b.foto === 'string' && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(b.foto) && b.foto.length < 120000 ? b.foto : null;
  return { ok: true, item: { ...(b.id ? { id: String(b.id) } : {}), nome, unidade, categoria, obs, foto } };
}

/** Os itens mais comuns de obra, para o lojista pôr na lista com um toque. */
export const ITENS_COMUNS = Object.freeze([
  ['Cimento CP II, saco de 50 kg', 'saco'], ['Areia média', 'm³'], ['Areia fina', 'm³'], ['Brita 1', 'm³'], ['Tijolo baiano 9 furos', 'milheiro'],
  ['Bloco de concreto 14x19x39', 'un'], ['Cal hidratada, saco de 20 kg', 'saco'], ['Vergalhão 3/8, barra de 12 m', 'barra'], ['Arame recozido', 'kg'],
  ['Prego 17x27', 'kg'], ['Parafuso com bucha', 'pacote'], ['Tubo de PVC 25 mm', 'barra'], ['Tubo de esgoto 100 mm', 'barra'], ['Joelho de PVC 25 mm', 'un'],
  ['Fita veda-rosca', 'rolo'], ['Registro de gaveta 3/4', 'un'], ["Caixa d'água de 1.000 L", 'un'], ['Fio 2,5 mm, rolo de 100 m', 'rolo'],
  ['Disjuntor 20 A', 'un'], ['Tomada 10 A com placa', 'un'], ['Interruptor com placa', 'un'], ['Eletroduto corrugado 3/4', 'rolo'],
  ['Tinta acrílica, lata de 18 L', 'lata'], ['Massa corrida, balde de 25 kg', 'balde'], ['Rolo de lã 23 cm', 'un'], ['Lixa de parede', 'folha'],
  ['Argamassa colante AC-II', 'saco'], ['Rejunte', 'kg'], ['Piso cerâmico', 'm²'], ['Telha cerâmica', 'milheiro'], ['Caibro 5x6', 'peça'], ['Ripa', 'dúzia'],
].map(([nome, unidade]) => Object.freeze({ nome, unidade, categoria: adivinharCategoria(nome) })));

const UFS = new Set(['AC', 'AL', 'AM', 'AP', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MG', 'MS', 'MT', 'PA', 'PB', 'PE', 'PI', 'PR', 'RJ', 'RN', 'RO', 'RR', 'RS', 'SC', 'SE', 'SP', 'TO']);

/**
 * Confere o cadastro da loja (o "Sou loja"). Sem preço, sem documento. O WhatsApp é o da loja (o que os vendedores
 * usam): o número do link vem de numeroDoLink (js/whatsapp.js).
 * @returns {{ok: boolean, erros: Object<string,string>, loja: object|null}}
 */
export function validarCadastroDaLoja(b, numeroDoLink) {
  const erros = {};
  const nome = String(b.nome || '').replace(/\s+/g, ' ').trim().slice(0, 80);
  if (nome.length < 2) erros.nome = 'Escreva o nome da loja.';
  const categorias = [...new Set((b.categorias || []).filter((c) => IDS_DE_CATEGORIA.has(c)))];
  if (!categorias.length) erros.categorias = 'Marque pelo menos um tipo de material.';
  const cidade = String(b.cidade || '').replace(/\s+/g, ' ').trim().slice(0, 60);
  if (!cidade) erros.cidade = 'Diga a cidade da loja.';
  const uf = String(b.uf || '').toUpperCase().trim();
  if (!UFS.has(uf)) erros.uf = 'Escolha o estado.';
  const bairro = String(b.bairro || '').replace(/\s+/g, ' ').trim().slice(0, 60);
  const numero = typeof numeroDoLink === 'function' ? numeroDoLink(b.whatsapp) : null;
  if (!numero) erros.whatsapp = 'Escreva o WhatsApp da loja com DDD.';
  const horario = Array.isArray(b.horario) && b.horario.length === 7 ? b.horario.map((d) => (d && diaDoHorarioValido(d) ? [d[0], d[1]] : null)) : [null, null, null, null, null, null, null];
  const raio = String(b.raioKm ?? '').trim() === '' ? null : Number(String(b.raioKm).replace(',', '.'));
  if (raio !== null && (!Number.isFinite(raio) || raio <= 0 || raio > 300)) erros.raioKm = 'O raio vai de 1 a 300 km.';
  const bairros = String(b.bairros || '').split(/[,;\n]/).map((x) => x.trim()).filter(Boolean).slice(0, 40).map((x) => x.slice(0, 60));
  const cidadeToda = b.cidadeToda === true;
  const entrega = b.entrega === true && (raio || bairros.length || cidadeToda) ? { raioKm: raio, bairros, cidadeToda } : null;
  const ponto = pontoDe({ lat: b.lat, lng: b.lng });
  if (Object.keys(erros).length) return { ok: false, erros, loja: null };
  return {
    ok: true,
    erros,
    loja: {
      nome, categorias, cidade, uf, bairro, whatsapp: numero,
      lat: ponto ? ponto.lat : null, lng: ponto ? ponto.lng : null,
      horario, entrega,
      prazo: String(b.prazo || '').trim().slice(0, 40) || 'a combinar',
      retira: b.retira !== false,
      taxa: String(b.taxa || '').trim().slice(0, 80) || 'a combinar',
      exemplo: false,
    },
  };
}

// ───────────────────────── profissional: raio e agenda ─────────────────────────

/** O raio de atendimento sugerido (km) por profissão. A pessoa muda no cadastro. */
const RAIOS = Object.freeze({
  pedreiro: 30, pintor: 30, eletricista: 30, encanador: 30, gesseiro: 30, azulejista: 30,
  serralheiro: 40, marceneiro: 40, vidraceiro: 40,
  'operador-maquinas': 80, demolicao: 80,
  poceiro: 150, 'energia-solar': 150,
});

/** { raioKm, online } sugeridos para a profissão (id de dados/profissoes.json) e o grupo dela. */
export function raioSugerido(profissao, grupo = '') {
  if (profissao === 'arquiteto' || /^engenheiro/.test(String(profissao))) return { raioKm: 100, online: true };
  if (Object.hasOwn(RAIOS, profissao)) return { raioKm: RAIOS[profissao], online: false };
  if (grupo === 'Projeto e consultoria') return { raioKm: 100, online: true };
  if (grupo === 'Serviços e máquinas') return { raioKm: 80, online: false };
  return { raioKm: 30, online: false };
}

export const TURNOS = Object.freeze([Object.freeze({ id: 'manha', nome: 'manhã' }), Object.freeze({ id: 'tarde', nome: 'tarde' })]);

/** Os turnos que o profissional atende num dia ('AAAA-MM-DD'), pela semana dele e pelos dias ocupados. */
export function turnosLivres(agenda, dia) {
  if (!agenda || (agenda.ocupados || []).includes(dia)) return [];
  const t = agenda.semana && agenda.semana[String(diaDaSemana(dia))];
  return Array.isArray(t) ? t.filter((x) => x === 'manha' || x === 'tarde') : [];
}

/** O dia está livre? */
export function livreNoDia(agenda, dia) {
  return turnosLivres(agenda, dia).length > 0;
}

/** A próxima data livre a partir de hoje (até 90 dias), ou null. */
export function proximaDataLivre(agenda, hoje) {
  if (!agenda || !agenda.semana) return null;
  for (let i = 0; i <= 90; i += 1) {
    const d = somarDias(hoje, i);
    if (livreNoDia(agenda, d)) return d;
  }
  return null;
}

/** "hoje", "amanhã", "sexta, 26/12". */
export function textoDoDia(dia, hoje) {
  if (!dia) return '';
  if (dia === hoje) return 'hoje';
  if (dia === somarDias(hoje, 1)) return 'amanhã';
  return `${NOMES_DOS_DIAS[diaDaSemana(dia)]}, ${formatarDiaCurto(dia)}`;
}

/** As linhas da semana do profissional: "seg: manhã e tarde". */
export function linhasDaSemana(semana) {
  return [1, 2, 3, 4, 5, 6, 0]
    .filter((d) => semana && Array.isArray(semana[String(d)]) && semana[String(d)].length)
    .map((d) => `${DIAS_CURTOS[d]}: ${semana[String(d)].map((t) => (t === 'manha' ? 'manhã' : 'tarde')).join(' e ')}`);
}

/**
 * O profissional atende este serviço onde a pessoa está? { atende: true|false|null, km, raio, dist, online }.
 * Com coordenadas: distância ≤ raio do serviço. Sem coordenadas: a mesma cidade atende; outra cidade só fica
 * "pergunte" (null) quando o raio passa de 50 km.
 */
export function atendeNoLocal(pro, profissao, onde) {
  const servicos = (pro && pro.servicos) || [];
  const servico = servicos.find((s) => !profissao || s.profissao === profissao) || servicos[0];
  const raio = servico ? Number(servico.raioKm) || 0 : 0;
  const d = distancia(onde, pro);
  const online = pro && pro.online === true;
  if (!temLugar(onde)) return { atende: null, km: null, raio, dist: d, online };
  if (d.km !== null) return { atende: d.km <= raio, km: d.km, raio, dist: d, online };
  if (d.mesmaCidade === true) return { atende: true, km: null, raio, dist: d, online };
  return { atende: raio >= 50 ? null : false, km: null, raio, dist: d, online };
}

// ───────────────────────── as mensagens prontas ─────────────────────────

export function quantidadeTexto(q) {
  const n = Number(q);
  return Number.isFinite(n) ? String(Math.round(n * 100) / 100).replace('.', ',') : String(q || '');
}

function textoDoLugar(onde) {
  const o = onde || {};
  return [o.bairro ? `bairro ${o.bairro}` : '', o.cidade ? `cidade ${o.cidade}${o.uf ? ` - ${o.uf}` : ''}` : ''].filter(Boolean).join(', ');
}

// O plural das unidades comuns ("2 sacos", "3 barras"); sigla (kg, m³, un) fica como está.
const PLURAIS = Object.freeze({ saco: 'sacos', barra: 'barras', lata: 'latas', galão: 'galões', rolo: 'rolos', peça: 'peças', caixa: 'caixas', unidade: 'unidades', metro: 'metros', milheiro: 'milheiros', tubo: 'tubos', pacote: 'pacotes', balde: 'baldes', folha: 'folhas', telha: 'telhas', tábua: 'tábuas', viga: 'vigas', dúzia: 'dúzias', carrada: 'carradas', rolinho: 'rolinhos' });

/** "2 sacos", "1 saco", "1,5 m³". */
export function unidadeNoPlural(unidade, quantidade) {
  const u = String(unidade || 'un');
  return Number(quantidade) > 1 && Object.hasOwn(PLURAIS, u) ? PLURAIS[u] : u;
}

/**
 * A mensagem do pedido de orçamento para a loja. Só bairro e cidade (a pessoa completa o endereço no WhatsApp).
 * @param {{linhas: {nome: string, unidade: string, quantidade: number}[], obs?: string, entrega: 'entregar'|'retirar',
 *   onde?: {bairro?: string, cidade?: string, uf?: string}}} o
 */
export function mensagemParaLoja(o) {
  const itens = (o.linhas || []).filter((l) => l && l.nome).map((l) => `- ${quantidadeTexto(l.quantidade)} ${unidadeNoPlural(l.unidade, l.quantidade)} de ${l.nome}`);
  const lugar = textoDoLugar(o.onde);
  const entrega = o.entrega === 'retirar' ? 'Vou retirar na loja.' : `Entrega no ${lugar || 'meu endereço (passo aqui)'}.`;
  const obs = String(o.obs || '').trim();
  return [
    'Olá! Vi sua loja no Já deu Obra. Quero orçamento de:',
    ...itens,
    obs ? `Observação: ${obs}` : '',
    entrega,
    'Pode me passar o preço e o prazo?',
  ].filter(Boolean).join('\n');
}

/**
 * A mensagem do pedido de orçamento para o profissional.
 * @param {{servico: string, oQue?: string, onde?: object, quando?: string, medidas?: string}} o
 */
export function mensagemParaProfissional(o) {
  const lugar = textoDoLugar(o.onde);
  return [
    `Olá! Vi seu perfil no Já deu Obra. Quero um orçamento de ${String(o.servico || 'serviço').toLowerCase()}.`,
    o.oQue ? `O que preciso: ${String(o.oQue).trim()}` : '',
    lugar ? `Onde: ${lugar}.` : '',
    o.quando ? `Quando: ${String(o.quando).trim()}.` : '',
    o.medidas ? `Medidas da obra: ${o.medidas}.` : '',
    'Pode me passar o preço e quando pode vir?',
  ].filter(Boolean).join('\n');
}

// ───────────────────────── o pedido de orçamento e as etapas ─────────────────────────
// Um pedido (coleção 'orcamentosPedidos'): { id, tipo: 'loja'|'profissional', ref, nome, exemplo, conta, situacao,
//   linha: [{ situacao, em, quem, texto }], resposta, pagamento, avaliacao, ... }.
// quem: 'cliente' (quem pediu) ou 'vendedor' (a loja ou o profissional).

export const SITUACOES_DO_PEDIDO = Object.freeze({
  enviado: Object.freeze({ nome: 'Enviado', tom: 'neutro', espera: 'Esperando a resposta' }),
  respondido: Object.freeze({ nome: 'Orçamento chegou', tom: 'alerta', espera: 'Veja e responda' }),
  aceito: Object.freeze({ nome: 'Aceito', tom: 'ok', espera: 'Combine o pagamento' }),
  pagamento: Object.freeze({ nome: 'Pagamento combinado', tom: 'ok', espera: '' }),
  saiu: Object.freeze({ nome: 'Saiu para entrega', tom: 'ok', espera: 'Marque quando receber' }),
  pronto: Object.freeze({ nome: 'Pronto para retirar', tom: 'ok', espera: 'Marque quando retirar' }),
  recebido: Object.freeze({ nome: 'Recebido', tom: 'ok', espera: '' }),
  comecou: Object.freeze({ nome: 'Serviço começou', tom: 'ok', espera: '' }),
  terminado: Object.freeze({ nome: 'Serviço terminado', tom: 'alerta', espera: 'Confira e dê a nota' }),
  concluido: Object.freeze({ nome: 'Concluído', tom: 'ok', espera: '' }),
  recusado: Object.freeze({ nome: 'Recusado', tom: 'perigo', espera: '' }),
  cancelado: Object.freeze({ nome: 'Cancelado', tom: 'perigo', espera: '' }),
});

/** As etapas na ordem, para a linha do tempo (o caminho feliz de cada tipo). */
export const CAMINHO = Object.freeze({
  loja: Object.freeze(['enviado', 'respondido', 'aceito', 'pagamento', 'saiu', 'recebido']),
  lojaRetira: Object.freeze(['enviado', 'respondido', 'aceito', 'pagamento', 'pronto', 'recebido']),
  profissional: Object.freeze(['enviado', 'respondido', 'aceito', 'pagamento', 'comecou', 'terminado', 'concluido']),
});

export const FINAIS = Object.freeze(['recebido', 'concluido', 'recusado', 'cancelado']);

/**
 * As ações: quem pode, de quais situações, para qual, e de qual tipo de pedido.
 * O servidor confere a mesma tabela (docs/loja-servidor.md).
 */
export const ACOES_DO_PEDIDO = Object.freeze({
  responder: Object.freeze({ quem: 'vendedor', de: ['enviado'], para: 'respondido', nome: 'Mandar o orçamento' }),
  'nao-atende': Object.freeze({ quem: 'vendedor', de: ['enviado'], para: 'cancelado', nome: 'Não vou atender' }),
  aceitar: Object.freeze({ quem: 'cliente', de: ['respondido'], para: 'aceito', nome: 'Aceitar' }),
  recusar: Object.freeze({ quem: 'cliente', de: ['respondido'], para: 'recusado', nome: 'Recusar' }),
  ajuste: Object.freeze({ quem: 'cliente', de: ['respondido'], para: 'enviado', nome: 'Pedir ajuste' }),
  pagamento: Object.freeze({ quem: 'cliente', de: ['aceito'], para: 'pagamento', nome: 'Pagamento combinado' }),
  pago: Object.freeze({ quem: 'cliente', de: ['pagamento', 'saiu', 'pronto', 'comecou', 'terminado'], para: null, nome: 'Já paguei' }),
  saiu: Object.freeze({ quem: 'vendedor', de: ['pagamento'], para: 'saiu', nome: 'Saiu para entrega', tipo: 'loja', entrega: 'entregar' }),
  pronto: Object.freeze({ quem: 'vendedor', de: ['pagamento'], para: 'pronto', nome: 'Pronto para retirar', tipo: 'loja', entrega: 'retirar' }),
  recebi: Object.freeze({ quem: 'cliente', de: ['saiu', 'pronto'], para: 'recebido', nome: 'Recebi', tipo: 'loja' }),
  comecar: Object.freeze({ quem: 'vendedor', de: ['pagamento'], para: 'comecou', nome: 'Serviço começou', tipo: 'profissional' }),
  terminar: Object.freeze({ quem: 'vendedor', de: ['comecou'], para: 'terminado', nome: 'Serviço terminado', tipo: 'profissional' }),
  concluir: Object.freeze({ quem: 'cliente', de: ['terminado'], para: 'concluido', nome: 'Concluir e dar a nota', tipo: 'profissional' }),
  cancelar: Object.freeze({ quem: 'cliente', de: ['enviado', 'respondido', 'aceito', 'pagamento'], para: 'cancelado', nome: 'Cancelar o pedido' }),
});

/** As ações que este lado pode fazer agora no pedido. */
export function acoesPossiveis(pedido, quem) {
  if (!pedido) return [];
  return Object.entries(ACOES_DO_PEDIDO)
    .filter(([, a]) => a.quem === quem && a.de.includes(pedido.situacao) && (!a.tipo || a.tipo === pedido.tipo)
      && (!a.entrega || a.entrega === pedido.entrega) && !(a.para === null && pedido.pagamento && pedido.pagamento.pago))
    .map(([id]) => id);
}

const FORMAS_DE_COBRAR = Object.freeze({ total: 'pelo serviço', diaria: 'por diária', m2: 'por m²' });
export const FORMAS_DE_PAGAR = Object.freeze(['Pix', 'Dinheiro', 'Cartão na entrega', 'Boleto', 'Transferência']);

/** Confere a resposta da loja: preço de cada item (centavos), taxa, prazo, formas de pagamento e validade. */
export function validarRespostaDaLoja(pedido, b) {
  const erros = {};
  const itens = (pedido.linhas || []).map((l, i) => {
    const preco = b.precos ? b.precos[i] : null;
    if (preco !== null && preco !== undefined && (!Number.isSafeInteger(preco) || preco < 0)) erros[`p${i}`] = 'Preço em real.';
    return { nome: l.nome, unidade: l.unidade, quantidade: l.quantidade, preco: Number.isSafeInteger(preco) ? preco : null, total: Number.isSafeInteger(preco) ? Math.round(preco * Number(l.quantidade || 0)) : 0 };
  });
  if (!itens.some((l) => l.preco !== null)) erros.p0 = erros.p0 || 'Ponha o preço de pelo menos um item.';
  const taxa = b.taxa === null || b.taxa === undefined ? 0 : b.taxa;
  if (!Number.isSafeInteger(taxa) || taxa < 0) erros.taxa = 'A taxa é um valor em real (ou deixe vazio).';
  const formas = (b.formas || []).filter((f) => FORMAS_DE_PAGAR.includes(f));
  if (!formas.length) erros.formas = 'Marque como a loja aceita receber.';
  if (Object.keys(erros).length) return { ok: false, erros };
  const soma = itens.reduce((t, l) => t + l.total, 0);
  return {
    ok: true,
    resposta: {
      itens,
      taxa: pedido.entrega === 'retirar' ? 0 : taxa,
      total: soma + (pedido.entrega === 'retirar' ? 0 : taxa),
      prazo: String(b.prazo || '').trim().slice(0, 60) || 'a combinar',
      formas,
      validade: String(b.validade || '').trim().slice(0, 40) || '7 dias',
      obs: String(b.obs || '').trim().slice(0, 300),
      simulada: b.simulada === true,
    },
  };
}

/** Confere a resposta do profissional: valor e forma, o que inclui, data de início, formas de pagamento e o sinal. */
export function validarRespostaDoProfissional(b) {
  const erros = {};
  if (!Number.isSafeInteger(b.valor) || b.valor <= 0) erros.valor = 'Escreva o valor em real.';
  const forma = Object.hasOwn(FORMAS_DE_COBRAR, b.forma) ? b.forma : 'total';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(b.inicio || ''))) erros.inicio = 'Escolha a data de começar.';
  const formas = (b.formas || []).filter((f) => FORMAS_DE_PAGAR.includes(f));
  if (!formas.length) erros.formas = 'Marque como você aceita receber.';
  if (Object.keys(erros).length) return { ok: false, erros };
  return {
    ok: true,
    resposta: {
      valor: b.valor, forma, inclui: String(b.inclui || '').trim().slice(0, 300), inicio: b.inicio, formas,
      sinal: String(b.sinal || '').trim().slice(0, 80), obs: String(b.obs || '').trim().slice(0, 300), simulada: b.simulada === true,
    },
  };
}

/** "R$ 250,00 por diária". */
export function textoDoValorDoProfissional(resposta, dinheiro) {
  if (!resposta) return '';
  return `${dinheiro(resposta.valor)} ${FORMAS_DE_COBRAR[resposta.forma] || ''}`.trim();
}

/**
 * Faz a ação no pedido e devolve o pedido novo (com a linha do tempo), ou { erro }.
 * @param {object} pedido
 * @param {string} acao chave de ACOES_DO_PEDIDO
 * @param {{quem: 'cliente'|'vendedor', agora: string, resposta?: object, pagamento?: object, avaliacao?: object,
 *   texto?: string}} o
 */
export function agirNoPedido(pedido, acao, o) {
  const a = ACOES_DO_PEDIDO[acao];
  if (!a) return { erro: 'acao' };
  if (!acoesPossiveis(pedido, o.quem).includes(acao)) return { erro: 'situacao' };
  const novo = { ...pedido, linha: [...(pedido.linha || [])] };
  let texto = a.para ? SITUACOES_DO_PEDIDO[a.para].nome : a.nome;
  if (acao === 'responder') {
    if (!o.resposta) return { erro: 'resposta' };
    novo.resposta = o.resposta;
    texto = o.resposta.simulada ? 'O orçamento chegou (resposta simulada)' : 'O orçamento chegou';
  }
  if (acao === 'ajuste') {
    novo.ajustePedido = String(o.texto || '').trim().slice(0, 300);
    novo.respostaAnterior = pedido.resposta || null;
    novo.resposta = null;
    texto = novo.ajustePedido ? `Pediu ajuste: ${novo.ajustePedido}` : 'Pediu ajuste no orçamento';
  }
  if (acao === 'pagamento') {
    const forma = String((o.pagamento && o.pagamento.forma) || '').trim().slice(0, 60);
    if (!forma) return { erro: 'forma' };
    novo.pagamento = { forma, pago: Boolean(o.pagamento.pago), obs: String(o.pagamento.obs || '').trim().slice(0, 140) };
    texto = `Pagamento combinado: ${forma}${novo.pagamento.pago ? ' (já pago)' : ''}`;
  }
  if (acao === 'pago') {
    novo.pagamento = { ...(pedido.pagamento || { forma: '' }), pago: true };
    texto = 'Marcou que já pagou';
  }
  if (acao === 'concluir') {
    const nota = Number(o.avaliacao && o.avaliacao.nota);
    if (!Number.isInteger(nota) || nota < 1 || nota > 5) return { erro: 'nota' };
    novo.avaliacao = { nota, comentario: String(o.avaliacao.comentario || '').trim().slice(0, 200), em: o.agora };
    texto = `Concluído · nota ${nota}`;
  }
  if (acao === 'nao-atende') texto = pedido.tipo === 'loja' ? 'A loja não vai atender este pedido' : 'O profissional não vai atender este pedido';
  if (a.para) novo.situacao = a.para;
  novo.linha.push({ situacao: novo.situacao, em: o.agora, quem: o.quem, texto });
  return { pedido: novo };
}

/** O pedido ainda está andando? */
export function emAberto(pedido) {
  return Boolean(pedido) && !FINAIS.includes(pedido.situacao);
}

/** O id do contato salvo: 'loja-<id>' ou 'profissional-<id>'. */
export function idDoContato(tipo, ref) {
  return `${tipo === 'loja' ? 'loja' : 'profissional'}-${String(ref).toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 60)}`;
}

// ───────────────────────── a resposta simulada dos EXEMPLOS ─────────────────────────
// Sem servidor, a resposta não chega de outro aparelho. Para testar, a loja e o profissional de EXEMPLO respondem
// sozinhos (valores plausíveis, marcados "resposta simulada"). Nunca para cadastro de verdade.

const PRECOS_DE_EXEMPLO = Object.freeze([
  ['cimento', 3900], ['areia', 16000], ['brita', 17000], ['tijolo', 95000], ['bloco', 450], ['cal ', 1800], ['vergalhao', 5200],
  ['arame', 2200], ['prego', 1900], ['tubo', 3200], ['cano', 3200], ['joelho', 250], ['veda rosca', 500], ['registro', 4500],
  ['fio', 28000], ['disjuntor', 1800], ['tomada', 1400], ['caixa de luz', 250], ['tinta', 38000], ['massa corrida', 9000],
  ['selador', 16000], ['rolo', 2500], ['lixa', 150], ['fita crepe', 900], ['argamassa', 2600], ['rejunte', 600],
  ['parafuso', 1500], ['bucha', 800], ['dobradica', 1200], ['cadeado', 3500], ['disco', 600], ['eletrodo', 3800], ['metalon', 6500],
  ['telha ceramica', 120000], ['fibrocimento', 4800], ['cumeeira', 900], ['caibro', 2200], ['ripa', 3600], ['tabua', 3000],
]);

/** O preço simulado de um item (centavos por unidade), pelo nome. */
export function precoSimulado(nome) {
  const t = ` ${simples(nome)} `;
  const achado = PRECOS_DE_EXEMPLO.find(([p]) => t.includes(` ${p}`));
  return achado ? achado[1] : 2500;
}

/** A resposta simulada da loja de exemplo. */
export function respostaSimuladaDaLoja(pedido, loja) {
  return validarRespostaDaLoja(pedido, {
    precos: (pedido.linhas || []).map((l) => precoSimulado(l.nome)),
    taxa: pedido.entrega === 'retirar' ? 0 : 2500,
    prazo: (loja && loja.prazo) || '1 dia',
    formas: ['Pix', 'Dinheiro', 'Cartão na entrega'],
    validade: '3 dias',
    obs: 'Resposta simulada da loja de exemplo, só para testar.',
    simulada: true,
  }).resposta;
}

const VALORES_DE_SERVICO = Object.freeze({
  pedreiro: [25000, 'diaria', 'Mão de obra; o material é por sua conta.'],
  eletricista: [180000, 'total', 'Mão de obra da instalação; o material é por sua conta.'],
  encanador: [120000, 'total', 'Mão de obra; o material é por sua conta.'],
  pintor: [1800, 'm2', 'Massa e pintura de 2 demãos; a tinta é por sua conta.'],
  'engenheiro-civil': [350000, 'total', 'Projeto e ART; 2 visitas na obra.'],
});

/** A resposta simulada do profissional de exemplo (a data é a próxima livre da agenda dele). */
export function respostaSimuladaDoProfissional(pedido, inicio) {
  const [valor, forma, inclui] = VALORES_DE_SERVICO[pedido.profissao] || [30000, 'diaria', 'Mão de obra.'];
  return validarRespostaDoProfissional({
    valor, forma, inclui, inicio, formas: ['Pix', 'Dinheiro'], sinal: forma === 'total' ? '30% no começo' : '', obs: 'Resposta simulada do profissional de exemplo, só para testar.', simulada: true,
  }).resposta;
}

/** A próxima ação do vendedor de EXEMPLO, para o botão "Avançar (simulação)". */
export function proximaDoVendedor(pedido) {
  const ordem = ['responder', 'saiu', 'pronto', 'comecar', 'terminar'];
  const pode = acoesPossiveis(pedido, 'vendedor');
  return ordem.find((a) => pode.includes(a)) || null;
}
