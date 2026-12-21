
import { db } from "./firebase.js";

import {
  doc,
  getDoc,
  onSnapshot,
} from "https://www.gstatic.com/firebasejs/12.19.0/firebase-firestore.js";

const COLLECTION_NAME = "configuracoes";
const DOC_ID = "geral";
const FUSO_HORARIO = "America/Sao_Paulo";

const DIAS_SEMANA = [
  "domingo",
  "segunda",
  "terca",
  "quarta",
  "quinta",
  "sexta",
  "sabado",
];

export async function buscarConfiguracoes() {
  const ref = doc(db, COLLECTION_NAME, DOC_ID);
  const snap = await getDoc(ref);

  if (!snap.exists()) {
    return null;
  }

  return {
    id: snap.id,
    ...snap.data(),
  };
}

export function ouvirConfiguracoes(callback) {
  const ref = doc(db, COLLECTION_NAME, DOC_ID);

  return onSnapshot(ref, (snap) => {
    if (!snap.exists()) {
      callback(null);
      return;
    }

    callback({
      id: snap.id,
      ...snap.data(),
    });
  });
}

/**
 * Retorna a data atual no fuso horário de São Paulo.
 * Formato: AAAA-MM-DD
 */
export function obterDataAtualSaoPaulo() {
  const partes = new Intl.DateTimeFormat("en-CA", {
    timeZone: FUSO_HORARIO,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());

  const valores = Object.fromEntries(
    partes.map(({ type, value }) => [type, value])
  );

  return `${valores.year}-${valores.month}-${valores.day}`;
}

/**
 * Retorna o dia da semana considerando São Paulo.
 */
export function obterDiaSemanaSaoPaulo() {
  const dia = new Intl.DateTimeFormat("pt-BR", {
    timeZone: FUSO_HORARIO,
    weekday: "long",
  })
    .format(new Date())
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/-feira$/, "");

  return DIAS_SEMANA.includes(dia) ? dia : null;
}

/**
 * Determina a modalidade efetiva de entrega.
 *
 * Prioridade:
 * 1. Substituição manual válida para hoje.
 * 2. Programação semanal.
 * 3. Configuração antiga modoEntrega.
 * 4. PROPRIA como padrão.
 */
export function obterEstadoModalidadeEntrega(delivery = {}) {
  const dataAtual = obterDataAtualSaoPaulo();
  const diaAtual = obterDiaSemanaSaoPaulo();

  const substituicao = delivery.substituicaoDiaria;

  if (
    substituicao?.data === dataAtual &&
    ["PROPRIA", "SOB_DEMANDA"].includes(substituicao.modo)
  ) {
    return {
      modo: substituicao.modo,
      origem: "SUBSTITUICAO_DIARIA",
      data: dataAtual,
      dia: diaAtual,
    };
  }

  const modoProgramado = delivery.programacaoSemanal?.[diaAtual];

  if (["PROPRIA", "SOB_DEMANDA"].includes(modoProgramado)) {
    return {
      modo: modoProgramado,
      origem: "PROGRAMACAO_SEMANAL",
      data: dataAtual,
      dia: diaAtual,
    };
  }

  const modoLegado = delivery.modoEntrega;

  if (["PROPRIA", "SOB_DEMANDA"].includes(modoLegado)) {
    return {
      modo: modoLegado,
      origem: "LEGADO",
      data: dataAtual,
      dia: diaAtual,
    };
  }

  return {
    modo: "PROPRIA",
    origem: "PADRAO",
    data: dataAtual,
    dia: diaAtual,
  };
}

export function obterModoEntregaEfetivo(delivery = {}) {
  return obterEstadoModalidadeEntrega(delivery).modo;
}

/**
 * Recupera a tabela e o raio da modalidade efetiva.
 * Mantém compatibilidade com a configuração antiga.
 */
export function obterConfiguracaoEntregaEfetiva(delivery = {}) {
  const estado = obterEstadoModalidadeEntrega(delivery);

  let configuracao;

  if (estado.modo === "SOB_DEMANDA") {
    configuracao =
      delivery.configuracaoEntregaSobDemanda ||
      delivery.configuracaoEntregaPropria ||
      delivery.configuracaoEntrega;
  } else {
    configuracao =
      delivery.configuracaoEntregaPropria ||
      delivery.configuracaoEntrega;
  }

  configuracao = configuracao || {};

  return {
    ...configuracao,
    raio: Number(
      configuracao.raio ??
      delivery.raioMaximoKm ??
      7
    ),
    faixas: Array.isArray(configuracao.faixas)
      ? configuracao.faixas
      : [],
    modo: estado.modo,
    origem: estado.origem,
    data: estado.data,
    dia: estado.dia,
  };
}
