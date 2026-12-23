import { db } from "../../../js/services/firebase.js";

import {
  doc,
  getDoc,
} from "https://www.gstatic.com/firebasejs/12.19.0/firebase-firestore.js";

import {
  obterModoEntregaEfetivo,
} from "../../../js/services/config.js";

// Coordenadas utilizadas pelo sistema atual do Lanches Marini.
const ORIGEM = {
  latitude: -23.000761054962886,
  longitude: -47.51735362883598,
};

const ENDERECO_ORIGEM = "LANCHES MARINI — Av. Pio XII, 1090, Capivari - SP";

const REF_CONFIGURACOES = doc(db, "configuracoes", "geral");

const GEOCODING_URL = "/api/geocode";
const OSRM_URL = "https://router.project-osrm.org/route/v1/driving";

const enderecoInput = document.getElementById("enderecoDestino");
const sugestoesEl = document.getElementById("sugestoesEndereco");
const modoTarifaEl = document.getElementById("modoTarifa");

const btnCalcular = document.getElementById("btnCalcularEntrega");
const btnLimpar = document.getElementById("btnLimparEntrega");

const resultadoDistancia = document.getElementById("resultadoDistancia");
const resultadoPreco = document.getElementById("resultadoPreco");
const detalhesTarifa = document.getElementById("detalhesTarifa");
const statusCalculo = document.getElementById("statusCalculo");

let configuracaoDelivery = {};
let destinoSelecionado = null;
let temporizadorBusca = null;
let controladorBusca = null;

let numeroBusca = 0;
let numeroCalculo = 0;

let mapa;
let marcadorOrigem;
let marcadorDestino;
let rotaAtual;

function formatarMoeda(valor) {
  return Number(valor).toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
  });
}

function formatarDistancia(distancia) {
  return `${distancia.toLocaleString("pt-BR", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })} km`;
}

function definirStatus(mensagem, erro = false) {
  statusCalculo.textContent = mensagem;
  statusCalculo.style.color = erro ? "#b42318" : "#555";
}

function obterConfiguracaoTarifa() {
  const modo = modoTarifaEl.value;

  if (modo === "SOB_DEMANDA") {
    return (
      configuracaoDelivery.configuracaoEntregaSobDemanda || {
        tempo: 50,
        raio: 7,
        faixas: [],
      }
    );
  }

  return (
    configuracaoDelivery.configuracaoEntregaPropria ||
    configuracaoDelivery.configuracaoEntrega || {
      tempo: 50,
      raio: 7,
      faixas: [],
    }
  );
}

function buscarFaixaTarifa(distanciaKm) {
  const configuracao = obterConfiguracaoTarifa();

  const raioMaximo = Number(configuracao.raio ?? 7);

  const faixas = [...(configuracao.faixas || [])]
    .map((faixa) => ({
      limiteKm: Number(faixa.limiteKm),
      taxa: Number(faixa.taxa),
    }))
    .filter(
      (faixa) =>
        Number.isFinite(faixa.limiteKm) &&
        Number.isFinite(faixa.taxa) &&
        faixa.limiteKm >= 0 &&
        faixa.taxa >= 0
    )
    .sort((a, b) => a.limiteKm - b.limiteKm);

  if (distanciaKm > raioMaximo) {
    return {
      encontrada: false,
      motivo: `A distância calculada ultrapassa o raio máximo configurado de ${raioMaximo} km.`,
    };
  }

  const faixa = faixas.find(
    (item) => distanciaKm <= item.limiteKm
  );

  if (!faixa) {
    return {
      encontrada: false,
      motivo: "Não existe uma faixa de preço cadastrada para essa distância.",
    };
  }

  return {
    encontrada: true,
    taxa: faixa.taxa,
    limiteKm: faixa.limiteKm,
  };
}

async function carregarConfiguracoes() {
  const snap = await getDoc(REF_CONFIGURACOES);

  if (!snap.exists()) {
    throw new Error("As configurações do restaurante não foram encontradas.");
  }

  const dados = snap.data();

  configuracaoDelivery = dados.delivery || {};

  // Define apenas a seleção inicial da calculadora.
  const modoInicial = obterModoEntregaEfetivo(configuracaoDelivery);

  modoTarifaEl.value = modoInicial;

  const configuracao = obterConfiguracaoTarifa();

  console.log("Modalidade inicial da calculadora:", {
    modo: modoInicial,
    configuracao,
  });

  if (!Array.isArray(configuracao.faixas) || !configuracao.faixas.length) {
    definirStatus(
      "A tabela da modalidade selecionada ainda não possui faixas de preço cadastradas.",
      true,
    );
  } else {
    definirStatus(
      `Calculadora iniciada com a modalidade ${modoInicial === "PROPRIA" ? "Entrega própria" : "Sob demanda"
      }.`,
    );
  }
}

function inicializarMapa() {
  mapa = L.map("mapaCalculadora").setView(
    [ORIGEM.latitude, ORIGEM.longitude],
    14
  );

  L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    maxZoom: 19,
  }).addTo(mapa);

  marcadorOrigem = L.marker([
    ORIGEM.latitude,
    ORIGEM.longitude,
  ])
    .addTo(mapa)
    .bindPopup(ENDERECO_ORIGEM);

  setTimeout(() => mapa.invalidateSize(), 200);
}

function obterTextoEndereco(props) {
  const nomeRua = props.street || props.name || "Endereço";
  const numero = props.housenumber || "";
  const bairro =
    props.district ||
    props.suburb ||
    props.city_district ||
    props.neighbourhood ||
    "";

  const cidade =
    props.city ||
    props.town ||
    props.village ||
    props.county ||
    "";

  const estado = props.state || "";

  const primeiraParte = [nomeRua, numero].filter(Boolean).join(", ");

  return [
    primeiraParte,
    bairro,
    cidade,
    estado,
  ]
    .filter(Boolean)
    .join(" — ");
}

function ocultarSugestoes() {
  sugestoesEl.replaceChildren();
  sugestoesEl.style.display = "none";
}


async function buscarSugestoes(texto, idBusca, signal) {
  const params = new URLSearchParams({
    q: texto,
  });

  const resposta = await fetch(
    `${GEOCODING_URL}?${params}`,
    {
      headers: {
        Accept: "application/json",
      },
      signal,
    }
  );

  if (idBusca !== numeroBusca) return;

  if (!resposta.ok) {
    let mensagem = "Não foi possível pesquisar os endereços.";

    try {
      const erro = await resposta.json();
      mensagem = erro.error || mensagem;
    } catch { }

    throw new Error(mensagem);
  }

  const dados = await resposta.json();

  if (idBusca !== numeroBusca) return;

  const resultados = (dados.features || [])
    .map((feature) => {
      const coordenadas = feature.geometry?.coordinates;
      const props = feature.properties || {};

      if (
        !Array.isArray(coordenadas) ||
        coordenadas.length < 2
      ) {
        return null;
      }

      const longitude = Number(coordenadas[0]);
      const latitude = Number(coordenadas[1]);

      if (
        !Number.isFinite(longitude) ||
        !Number.isFinite(latitude) ||
        longitude < -180 ||
        longitude > 180 ||
        latitude < -90 ||
        latitude > 90
      ) {
        return null;
      }

      return {
        longitude,
        latitude,
        texto: obterTextoEndereco(props),
        detalhe: props.postcode || "",
      };
    })
    .filter((resultado) => resultado && resultado.texto);

  if (idBusca !== numeroBusca) return;

  sugestoesEl.replaceChildren();

  if (!resultados.length) {
    const vazio = document.createElement("div");

    vazio.className = "sugestao-endereco";
    vazio.textContent = "Nenhum endereço encontrado.";

    sugestoesEl.appendChild(vazio);
    sugestoesEl.style.display = "block";

    return;
  }

  resultados.forEach((resultado) => {
    const botao = document.createElement("button");

    botao.type = "button";
    botao.className = "sugestao-endereco";

    const titulo = document.createElement("span");
    titulo.textContent = resultado.texto;

    botao.appendChild(titulo);

    if (resultado.detalhe) {
      const detalhe = document.createElement("small");

      detalhe.textContent = `CEP: ${resultado.detalhe}`;

      botao.appendChild(detalhe);
    }

    botao.addEventListener("click", () => {
      if (idBusca !== numeroBusca) return;

      // Invalida qualquer cálculo anterior.
      numeroCalculo++;

      destinoSelecionado = resultado;
      enderecoInput.value = resultado.texto;

      btnCalcular.disabled = false;
      btnCalcular.textContent = "🔎 Calcular entrega";

      resultadoDistancia.textContent = "—";
      resultadoPreco.textContent = "—";

      detalhesTarifa.textContent =
        "O preço será calculado usando a tabela de tarifas cadastrada pelo administrador.";

      ocultarSugestoes();

      definirStatus(
        "Endereço selecionado. Clique em Calcular entrega."
      );
    });

    sugestoesEl.appendChild(botao);
  });

  sugestoesEl.style.display = "block";
}

enderecoInput.addEventListener("input", () => {
  destinoSelecionado = null;

  // Invalida cálculos anteriores.
  numeroCalculo++;

  btnCalcular.disabled = false;
  btnCalcular.textContent = "🔎 Calcular entrega";

  clearTimeout(temporizadorBusca);

  // Cancela a requisição anterior.
  if (controladorBusca) {
    controladorBusca.abort();
    controladorBusca = null;
  }

  const texto = enderecoInput.value.trim();
  const idBusca = ++numeroBusca;

  if (texto.length < 3) {
    ocultarSugestoes();
    definirStatus("");
    return;
  }

  ocultarSugestoes();

  controladorBusca = new AbortController();

  const signal = controladorBusca.signal;

  temporizadorBusca = setTimeout(async () => {
    try {
      definirStatus("Pesquisando endereços...");

      await buscarSugestoes(texto, idBusca, signal);

      if (idBusca === numeroBusca) {
        definirStatus("");
      }

    } catch (erro) {
      if (
        erro.name === "AbortError" ||
        idBusca !== numeroBusca
      ) {
        return;
      }

      ocultarSugestoes();

      definirStatus(
        erro.message ||
        "Não foi possível pesquisar os endereços. Tente novamente.",
        true
      );
    }
  }, 450);
});

document.addEventListener("click", (evento) => {
  if (
    !sugestoesEl.contains(evento.target) &&
    evento.target !== enderecoInput
  ) {
    ocultarSugestoes();
  }
});

async function calcularRota(destino) {
  const coordenadas =
    `${ORIGEM.longitude},${ORIGEM.latitude};` +
    `${destino.longitude},${destino.latitude}`;

  const url =
    `${OSRM_URL}/${coordenadas}` +
    "?overview=full&geometries=geojson";

  const resposta = await fetch(url);

  if (!resposta.ok) {
    throw new Error("Não foi possível calcular a rota pelas ruas.");
  }

  const dados = await resposta.json();

  if (
    dados.code !== "Ok" ||
    !Array.isArray(dados.routes) ||
    !dados.routes.length
  ) {
    throw new Error(
      "Não foi encontrada uma rota de carro entre os endereços."
    );
  }

  const rota = dados.routes[0];

  if (
    !Number.isFinite(rota.distance) ||
    rota.distance <= 0 ||
    !rota.geometry ||
    rota.geometry.type !== "LineString" ||
    !Array.isArray(rota.geometry.coordinates) ||
    rota.geometry.coordinates.length < 2 ||
    !rota.geometry.coordinates.every(
      (coordenada) =>
        Array.isArray(coordenada) &&
        coordenada.length >= 2 &&
        Number.isFinite(coordenada[0]) &&
        Number.isFinite(coordenada[1]) &&
        Math.abs(coordenada[0]) <= 180 &&
        Math.abs(coordenada[1]) <= 90
    )
  ) {
    throw new Error(
      "O serviço de rotas retornou coordenadas ou distância inválidas."
    );
  }

  return rota;
}

function desenharRota(destino, geometria) {
  if (rotaAtual) {
    mapa.removeLayer(rotaAtual);
  }

  if (marcadorDestino) {
    mapa.removeLayer(marcadorDestino);
  }

  rotaAtual = L.geoJSON(geometria).addTo(mapa);

  marcadorDestino = L.marker([
    destino.latitude,
    destino.longitude,
  ])
    .addTo(mapa)
    .bindPopup("Endereço de entrega");

  const limites = L.latLngBounds([
    [ORIGEM.latitude, ORIGEM.longitude],
    [destino.latitude, destino.longitude],
  ]);

  rotaAtual.eachLayer((layer) => {
    if (typeof layer.getBounds === "function") {
      limites.extend(layer.getBounds());
    }
  });

  mapa.fitBounds(limites, {
    padding: [30, 30],
    maxZoom: 16,
  });
}

async function calcularEntrega() {
  const idCalculo = ++numeroCalculo;

  if (!destinoSelecionado) {
    definirStatus(
      "Pesquise o endereço e selecione uma das sugestões antes de calcular.",
      true
    );

    enderecoInput.focus();
    return;
  }

  const destino = { ...destinoSelecionado };

  btnCalcular.disabled = true;
  btnCalcular.textContent = "Calculando...";

  resultadoDistancia.textContent = "—";
  resultadoPreco.textContent = "—";

  definirStatus("Calculando a rota pelas ruas...");

  try {
    const rota = await calcularRota(destino);

    if (idCalculo !== numeroCalculo) {
      return;
    }

    const distanciaKm = rota.distance / 1000;

    resultadoDistancia.textContent = formatarDistancia(distanciaKm);

    desenharRota(destino, rota.geometry);

    const faixa = buscarFaixaTarifa(distanciaKm);

    if (!faixa.encontrada) {
      resultadoPreco.textContent = "Indisponível";
      detalhesTarifa.textContent = faixa.motivo;
      definirStatus(faixa.motivo, true);
      return;
    }

    resultadoPreco.textContent = formatarMoeda(faixa.taxa);

    detalhesTarifa.textContent =
      `Tarifa aplicada: até ${faixa.limiteKm.toLocaleString("pt-BR")} km. ` +
      "O valor foi obtido da tabela cadastrada em Configuração de Entrega.";

    definirStatus("Distância e preço calculados com sucesso.");
  } catch (erro) {
    if (idCalculo !== numeroCalculo) {
      return;
    }

    definirStatus(
      erro.message || "Ocorreu um erro ao calcular a entrega.",
      true
    );
  } finally {
    if (idCalculo === numeroCalculo) {
      btnCalcular.disabled = false;
      btnCalcular.textContent = "🔎 Calcular entrega";
    }
  }
}

function limparConsulta() {
  numeroCalculo++;
  numeroBusca++;

  clearTimeout(temporizadorBusca);

  if (controladorBusca) {
    controladorBusca.abort();
    controladorBusca = null;
  }

  btnCalcular.disabled = false;
  btnCalcular.textContent = "🔎 Calcular entrega";

  enderecoInput.value = "";
  destinoSelecionado = null;

  ocultarSugestoes();

  resultadoDistancia.textContent = "—";
  resultadoPreco.textContent = "—";

  detalhesTarifa.textContent =
    "O preço será calculado usando a tabela de tarifas cadastrada pelo administrador.";

  definirStatus("");

  if (rotaAtual) {
    mapa.removeLayer(rotaAtual);
    rotaAtual = null;
  }

  if (marcadorDestino) {
    mapa.removeLayer(marcadorDestino);
    marcadorDestino = null;
  }

  mapa.setView([ORIGEM.latitude, ORIGEM.longitude], 14);
  marcadorOrigem.openPopup();
}

btnCalcular.addEventListener("click", calcularEntrega);
btnLimpar.addEventListener("click", limparConsulta);

modoTarifaEl.addEventListener("change", () => {
  numeroCalculo++;

  btnCalcular.disabled = false;
  btnCalcular.textContent = "🔎 Calcular entrega";
  resultadoPreco.textContent = "—";

  detalhesTarifa.textContent =
    "Tabela alterada. Calcule novamente para consultar o preço correspondente.";

  definirStatus("");
});

async function iniciar() {
  inicializarMapa();

  try {
    await carregarConfiguracoes();
  } catch (erro) {
    definirStatus(
      "Não foi possível carregar as tarifas do Firestore: " + erro.message,
      true
    );

    btnCalcular.disabled = true;
  }
}

iniciar();