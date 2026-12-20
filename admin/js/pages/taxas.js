import { db } from "../../../js/services/firebase.js";

import {
  doc,
  getDoc,
  setDoc,
  deleteField,
} from "https://www.gstatic.com/firebasejs/12.19.0/firebase-firestore.js";

import {
  obterDataAtualSaoPaulo,
  obterModoEntregaEfetivo,
  obterEstadoModalidadeEntrega,
} from "../../../js/services/config.js";

const REF = doc(db, "configuracoes", "geral");

const lista = document.getElementById("listaDistancias");
const btnSalvar = document.getElementById("btnSalvar");
const btnAdicionarDistancia = document.getElementById("btnAdicionarDistancia");
const tempoEntrega = document.getElementById("tempoEntrega");
const raioMaximo = document.getElementById("raioMaximo");

const btnEntregaPropria = document.getElementById("btnEntregaPropria");
const btnSobDemanda = document.getElementById("btnSobDemanda");

const DIAS_SEMANA = [
  ["domingo", "Domingo"],
  ["segunda", "Segunda-feira"],
  ["terca", "Terça-feira"],
  ["quarta", "Quarta-feira"],
  ["quinta", "Quinta-feira"],
  ["sexta", "Sexta-feira"],
  ["sabado", "Sábado"],
];

let modoEntrega = "PROPRIA";

let configuracoesEntrega = {
  PROPRIA: {
    tempo: 50,
    raio: 7,
    faixas: [],
  },
  SOB_DEMANDA: {
    tempo: 50,
    raio: 7,
    faixas: [],
  },
};

let programacaoSemanal = {};
let substituicaoDiaria = null;
let faixas = [];

function copiarConfiguracao(configuracao) {
  return {
    tempo: Number(configuracao?.tempo ?? 50),
    raio: Number(configuracao?.raio ?? 7),
    faixas: Array.isArray(configuracao?.faixas)
      ? structuredClone(configuracao.faixas)
      : [],
  };
}

function obterConfiguracaoEditada() {
  return {
    tempo: Number(tempoEntrega.value),
    raio: Number(raioMaximo.value),
    faixas: structuredClone(faixas),
  };
}

function salvarConfiguracaoEmMemoria() {
  document.querySelectorAll(".inputTaxa").forEach((input) => {
    const index = Number(input.dataset.index);

    if (faixas[index]) {
      faixas[index].taxa = Number(input.value);
    }
  });

  configuracoesEntrega[modoEntrega] = obterConfiguracaoEditada();
}

function renderizar() {
  lista.innerHTML = "";

  faixas.forEach((item, index) => {
    lista.innerHTML += `
      <tr>
        <td>Até ${Number(item.limiteKm).toString()} km</td>
        <td>${tempoEntrega.value} min</td>
        <td>
          <input
            type="number"
            value="${Number(item.taxa)}"
            data-index="${index}"
            class="inputTaxa"
          >
        </td>
        <td>
          <button
            type="button"
            class="btn btn-danger btnRemoverDistancia"
            data-index="${index}"
          >
            🗑
          </button>
        </td>
      </tr>
    `;
  });

  document.querySelectorAll(".btnRemoverDistancia").forEach((botao) => {
    botao.addEventListener("click", () => {
      const index = Number(botao.dataset.index);
      faixas.splice(index, 1);
      renderizar();
    });
  });
}

function aplicarModo() {
  const config = configuracoesEntrega[modoEntrega];

  if (!config) return;

  tempoEntrega.value = config.tempo ?? 50;
  raioMaximo.value = config.raio ?? 7;
  faixas = structuredClone(config.faixas || []);

  btnEntregaPropria.classList.toggle("ativo", modoEntrega === "PROPRIA");

  btnSobDemanda.classList.toggle("ativo", modoEntrega === "SOB_DEMANDA");

  renderizar();
}

function criarPainelProgramacao() {
  const painel = document.createElement("section");

  painel.id = "painelProgramacaoEntrega";
  painel.className = "panel taxas-card taxas-programacao-card";

  painel.innerHTML = `
    <div class="programacao-semanal-header">
      <h2>Programação semanal de entrega</h2>

      <p class="programacao-descricao">
        Defina a modalidade de entrega utilizada em cada dia da semana.
        Você pode escolher uma modalidade diferente para cada dia.
        A opção "Usar modalidade legada" mantém o comportamento anterior
        quando não houver programação definida.
      </p>
    </div>

    <div
      id="camposProgramacaoSemanal"
      class="programacao-dias"
    ></div>

    <div class="programacao-acoes">
      <button
        type="button"
        id="btnSalvarProgramacao"
        class="btn btn-primary"
      >
        💾 Salvar programação semanal
      </button>
    </div>

    <div class="substituicao-diaria">
      <div class="substituicao-diaria-header">
        <h2>Substituição de hoje</h2>

        <p class="substituicao-descricao">
          Altere temporariamente a modalidade de entrega de hoje,
          sem modificar a programação dos demais dias.
        </p>
      </div>

      <p
        id="statusSubstituicaoDiaria"
        role="status"
        aria-live="polite"
      ></p>

      <div class="substituicao-campo">
        <label for="modoSubstituicaoDiaria">
          Modalidade válida somente hoje
        </label>

        <select id="modoSubstituicaoDiaria" class="form-control">
          <option value="PROGRAMACAO">
            Seguir programação semanal
          </option>

          <option value="PROPRIA">
            Entrega própria
          </option>

          <option value="SOB_DEMANDA">
            Sob demanda
          </option>
        </select>
      </div>

      <div class="substituicao-acoes">
        <button
          type="button"
          id="btnSalvarSubstituicao"
          class="btn btn-primary"
        >
          Aplicar modalidade de hoje
        </button>
      </div>
    </div>
  `;

  btnSalvar.insertAdjacentElement("beforebegin", painel);

  const campos = painel.querySelector("#camposProgramacaoSemanal");

  DIAS_SEMANA.forEach(([dia, nome]) => {
    const grupo = document.createElement("div");
    grupo.className = "programacao-dia";

    const label = document.createElement("label");
    label.textContent = nome;
    label.htmlFor = `programacao-${dia}`;

    const select = document.createElement("select");
    select.id = `programacao-${dia}`;
    select.className = "form-control";

    select.innerHTML = `
      <option value="LEGADO">Usar modalidade legada</option>
      <option value="PROPRIA">Entrega própria</option>
      <option value="SOB_DEMANDA">Sob demanda</option>
    `;

    select.value = programacaoSemanal[dia] || "LEGADO";

    grupo.append(label, select);
    campos.appendChild(grupo);
  });

  painel
    .querySelector("#btnSalvarProgramacao")
    .addEventListener("click", salvarProgramacaoSemanal);

  painel
    .querySelector("#btnSalvarSubstituicao")
    .addEventListener("click", salvarSubstituicaoDiaria);
}

function atualizarPainelProgramacao() {
  DIAS_SEMANA.forEach(([dia]) => {
    const select = document.getElementById(`programacao-${dia}`);

    if (select) {
      select.value = programacaoSemanal[dia] || "LEGADO";
    }
  });

  const selectSubstituicao = document.getElementById("modoSubstituicaoDiaria");

  const status = document.getElementById("statusSubstituicaoDiaria");

  if (!selectSubstituicao || !status) return;

  const dataHoje = obterDataAtualSaoPaulo();

  if (substituicaoDiaria?.data === dataHoje) {
    selectSubstituicao.value = substituicaoDiaria.modo;

    status.textContent =
      `Substituição diária ativa (${dataHoje}). ` +
      `Origem: substituição manual. Modalidade: ${substituicaoDiaria.modo}.`;
  } else {
    selectSubstituicao.value = "PROGRAMACAO";

    status.textContent =
      "Sem substituição diária ativa. Origem: programação semanal " +
      "(ou modalidade legada quando não houver configuração para hoje).";
  }

  const estado = obterEstadoModalidadeEntrega({
    ...deliveryAtual,
    programacaoSemanal,
    substituicaoDiaria,
  });

  status.textContent += ` Modalidade efetiva: ${estado.modo}.`;
}

let deliveryAtual = {};

async function salvarProgramacaoSemanal() {
  const novaProgramacao = {};

  DIAS_SEMANA.forEach(([dia]) => {
    const valor = document.getElementById(`programacao-${dia}`).value;

    if (valor === "PROPRIA" || valor === "SOB_DEMANDA") {
      novaProgramacao[dia] = valor;
    }
  });

  try {
    await setDoc(
      REF,
      {
        delivery: {
          programacaoSemanal: novaProgramacao,
        },
      },
      { merge: true },
    );

    programacaoSemanal = novaProgramacao;

    atualizarPainelProgramacao();

    alert("Programação semanal salva com sucesso!");
  } catch (erro) {
    console.error("Erro ao salvar programação semanal:", erro);
    alert("Não foi possível salvar a programação semanal.");
  }
}

async function salvarSubstituicaoDiaria() {
  const modo = document.getElementById("modoSubstituicaoDiaria").value;

  try {
    if (modo === "PROGRAMACAO") {
      await setDoc(
        REF,
        {
          delivery: {
            substituicaoDiaria: deleteField(),
          },
        },
        { merge: true },
      );

      substituicaoDiaria = null;
    } else {
      const novaSubstituicao = {
        data: obterDataAtualSaoPaulo(),
        modo,
      };

      await setDoc(
        REF,
        {
          delivery: {
            substituicaoDiaria: novaSubstituicao,
          },
        },
        { merge: true },
      );

      substituicaoDiaria = novaSubstituicao;
    }

    atualizarPainelProgramacao();

    alert("Modalidade de hoje atualizada com sucesso!");
  } catch (erro) {
    console.error("Erro ao atualizar substituição diária:", erro);
    alert("Não foi possível atualizar a modalidade de hoje.");
  }
}

async function carregar() {
  const snap = await getDoc(REF);

  if (snap.exists()) {
    const dados = snap.data();
    deliveryAtual = dados.delivery || {};

    modoEntrega = obterModoEntregaEfetivo(deliveryAtual);

    configuracoesEntrega.PROPRIA = copiarConfiguracao(
      deliveryAtual.configuracaoEntregaPropria ||
        deliveryAtual.configuracaoEntrega,
    );

    configuracoesEntrega.SOB_DEMANDA = copiarConfiguracao(
      deliveryAtual.configuracaoEntregaSobDemanda,
    );

    programacaoSemanal = {
      ...(deliveryAtual.programacaoSemanal || {}),
    };

    substituicaoDiaria = deliveryAtual.substituicaoDiaria || null;
  }

  aplicarModo();
  criarPainelProgramacao();
  atualizarPainelProgramacao();
}

async function salvar() {
  document.querySelectorAll(".inputTaxa").forEach((input) => {
    const index = Number(input.dataset.index);

    if (faixas[index]) {
      faixas[index].taxa = Number(input.value);
    }
  });

  salvarConfiguracaoEmMemoria();

  const dadosParaSalvar = {
    delivery: {
      configuracaoEntregaPropria: configuracoesEntrega.PROPRIA,
      configuracaoEntregaSobDemanda: configuracoesEntrega.SOB_DEMANDA,
    },
  };

  // Mantém o campo legado sincronizado com a entrega própria.
  // Não o substitui pela tabela sob demanda.
  if (modoEntrega === "PROPRIA") {
    dadosParaSalvar.delivery.configuracaoEntrega = configuracoesEntrega.PROPRIA;
  }

  try {
    await setDoc(REF, dadosParaSalvar, { merge: true });
    alert("Configuração de tarifas salva!");
  } catch (erro) {
    console.error("Erro ao salvar tarifas:", erro);
    alert("Não foi possível salvar as tarifas.");
  }
}

btnAdicionarDistancia.addEventListener("click", () => {
  const distancia = prompt("Distância em km:");

  if (distancia === null || distancia.trim() === "") return;

  const limiteKm = Number(distancia);

  if (!Number.isFinite(limiteKm) || limiteKm < 0) {
    alert("Informe uma distância válida.");
    return;
  }

  const taxa = prompt("Valor da taxa:");

  if (taxa === null || taxa.trim() === "") return;

  const valorTaxa = Number(taxa);

  if (!Number.isFinite(valorTaxa) || valorTaxa < 0) {
    alert("Informe uma taxa válida.");
    return;
  }

  faixas.push({
    limiteKm,
    taxa: valorTaxa,
  });

  faixas.sort((a, b) => a.limiteKm - b.limiteKm);

  renderizar();
});

btnSalvar.addEventListener("click", salvar);

btnEntregaPropria.addEventListener("click", () => {
  salvarConfiguracaoEmMemoria();
  modoEntrega = "PROPRIA";
  aplicarModo();
});

btnSobDemanda.addEventListener("click", () => {
  salvarConfiguracaoEmMemoria();
  modoEntrega = "SOB_DEMANDA";
  aplicarModo();
});

carregar().catch((erro) => {
  console.error("Erro ao carregar configurações de entrega:", erro);
  alert("Não foi possível carregar as configurações de entrega.");
});
