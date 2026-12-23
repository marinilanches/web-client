
const ORIGEM = {
  latitude: -23.000761054962886,
  longitude: -47.51735362883598,
};

// Região de pesquisa: Capivari, Rafard e municípios próximos.
const BBOX = {
  minLon: -47.85,
  minLat: -23.20,
  maxLon: -47.25,
  maxLat: -22.75,
};

function dentroDaRegiao(latitude, longitude) {
  return (
    latitude >= BBOX.minLat &&
    latitude <= BBOX.maxLat &&
    longitude >= BBOX.minLon &&
    longitude <= BBOX.maxLon
  );
}

function normalizarPhoton(feature) {
  const coordenadas = feature.geometry?.coordinates;

  if (!Array.isArray(coordenadas)) return null;

  const longitude = Number(coordenadas[0]);
  const latitude = Number(coordenadas[1]);

  if (
    !Number.isFinite(latitude) ||
    !Number.isFinite(longitude) ||
    latitude < -90 ||
    latitude > 90 ||
    longitude < -180 ||
    longitude > 180 ||
    !dentroDaRegiao(latitude, longitude)
  ) {
    return null;
  }

  return {
    type: "Feature",
    geometry: {
      type: "Point",
      coordinates: [longitude, latitude],
    },
    properties: feature.properties || {},
  };
}

function normalizarLocationIQ(item) {
  const latitude = Number(item.lat);
  const longitude = Number(item.lon);

  if (
    !Number.isFinite(latitude) ||
    !Number.isFinite(longitude) ||
    latitude < -90 ||
    latitude > 90 ||
    longitude < -180 ||
    longitude > 180 ||
    !dentroDaRegiao(latitude, longitude)
  ) {
    return null;
  }

  const endereco = item.address || {};

  return {
    type: "Feature",
    geometry: {
      type: "Point",
      coordinates: [longitude, latitude],
    },
    properties: {
      name: item.name || endereco.road || item.display_name,
      street: endereco.road || "",
      housenumber: endereco.house_number || "",
      district:
        endereco.suburb ||
        endereco.neighbourhood ||
        endereco.city_district ||
        "",
      city:
        endereco.city ||
        endereco.town ||
        endereco.village ||
        endereco.municipality ||
        "",
      state: endereco.state || "São Paulo",
      postcode: endereco.postcode || "",
    },
  };
}

async function consultarPhoton(query) {
  const params = new URLSearchParams({
    q: query,
    limit: "8",
    lat: String(ORIGEM.latitude),
    lon: String(ORIGEM.longitude),
    zoom: "13",
    location_bias_scale: "0.2",
    bbox: [
      BBOX.minLon,
      BBOX.minLat,
      BBOX.maxLon,
      BBOX.maxLat,
    ].join(","),
    lang: "pt",
  });

  const resposta = await fetch(
    `https://photon.komoot.io/api/?${params}`,
    {
      headers: {
        Accept: "application/json",
      },
      signal: AbortSignal.timeout(7000),
    }
  );

  if (!resposta.ok) {
    throw new Error(`Photon respondeu HTTP ${resposta.status}`);
  }

  const dados = await resposta.json();

  if (!Array.isArray(dados.features)) {
    throw new Error("Resposta inválida do Photon.");
  }

  return dados.features
    .map(normalizarPhoton)
    .filter(Boolean);
}

async function consultarLocationIQ(query) {
  const chave = process.env.LOCATIONIQ_TOKEN;

  if (!chave) {
    throw new Error("Provedor alternativo não configurado.");
  }

  const params = new URLSearchParams({
    key: chave,
    q: query,
    format: "json",
    limit: "8",
    countrycodes: "br",
    viewbox: [
      BBOX.minLon,
      BBOX.maxLat,
      BBOX.maxLon,
      BBOX.minLat,
    ].join(","),
    bounded: "1",
    addressdetails: "1",
    dedupe: "1",
  });

  const resposta = await fetch(
    `https://api.locationiq.com/v1/autocomplete?${params}`,
    {
      headers: {
        Accept: "application/json",
      },
      signal: AbortSignal.timeout(7000),
    }
  );

  if (!resposta.ok) {
    throw new Error(`LocationIQ respondeu HTTP ${resposta.status}`);
  }

  const dados = await resposta.json();

  if (!Array.isArray(dados)) {
    throw new Error("Resposta inválida do LocationIQ.");
  }

  return dados
    .map(normalizarLocationIQ)
    .filter(Boolean);
}

module.exports = async (req, res) => {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");

    return res.status(405).json({
      error: "Método não permitido.",
    });
  }

  const query = String(req.query.q || "").trim();

  if (query.length < 3 || query.length > 150) {
    return res.status(400).json({
      error: "Informe um endereço válido.",
    });
  }

  try {
    let resultados = [];

    try {
      resultados = await consultarPhoton(query);
    } catch (erro) {
      console.warn("[Geocodificação] Photon indisponível:", erro.message);
    }

    // Utiliza o provedor independente se o Photon falhar
    // ou não encontrar endereços na região.
    if (!resultados.length) {
      try {
        resultados = await consultarLocationIQ(query);
      } catch (erro) {
        console.error(
          "[Geocodificação] LocationIQ indisponível:",
          erro.message
        );

        return res.status(503).json({
          error:
            "A pesquisa de endereços está temporariamente indisponível. Tente novamente.",
        });
      }
    }

    return res.status(200).json({
      type: "FeatureCollection",
      features: resultados,
    });

  } catch (erro) {
    console.error("[Geocodificação] Erro inesperado:", erro);

    return res.status(500).json({
      error: "Não foi possível pesquisar os endereços.",
    });
  }
};