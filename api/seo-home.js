
const fs = require("node:fs");
const path = require("node:path");

const { cert, getApps, initializeApp } = require("firebase-admin/app");
const { getFirestore } = require("firebase-admin/firestore");

const PROJECT_ID = "mesa-facil-62310";
const SITE_URL = "https://marinilanches.vercel.app";
const TEMPLATE_PATH = path.join(
  process.cwd(),
  "seo-home-template.html",
);

const MENU_MARKER = "<!-- SSR_MENU_CONTENT -->";

let firestoreInstance = null;

/* ==========================================================
   FIREBASE ADMIN
========================================================== */

function obterFirestoreAdmin() {
  if (firestoreInstance) {
    return firestoreInstance;
  }

  const credencialJson =
    process.env.FIREBASE_SERVICE_ACCOUNT_JSON;

  if (!credencialJson) {
    throw new Error(
      "FIREBASE_SERVICE_ACCOUNT_JSON não configurada.",
    );
  }

  const serviceAccount = JSON.parse(credencialJson);

  if (serviceAccount.project_id !== PROJECT_ID) {
    throw new Error(
      "A conta de serviço não pertence ao projeto esperado.",
    );
  }

  const app =
    getApps().find(
      (item) => item.name === "[DEFAULT]",
    ) ||
    initializeApp({
      credential: cert(serviceAccount),
      projectId: PROJECT_ID,
    });

  firestoreInstance = getFirestore(app);

  return firestoreInstance;
}

/* ==========================================================
   SEGURANÇA E NORMALIZAÇÃO
========================================================== */

function escaparHtml(valor = "") {
  return String(valor)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function normalizarOpcao(opcao) {
  if (!opcao || typeof opcao !== "object") {
    return null;
  }

  const preco = Number(opcao.preco || 0);

  return {
    id: String(opcao.id ?? ""),
    nome: String(opcao.nome ?? ""),
    name: String(opcao.name ?? ""),
    preco: Number.isFinite(preco) ? preco : 0,
  };
}

function normalizarGrupo(grupo) {
  if (!grupo || typeof grupo !== "object") {
    return null;
  }

  const itens = Array.isArray(grupo.itens)
    ? grupo.itens
    : [];

  const adicionais = Array.isArray(grupo.adicionais)
    ? grupo.adicionais
    : [];

  return {
    id: String(grupo.id ?? ""),
    nome: String(grupo.nome ?? ""),
    name: String(grupo.name ?? ""),

    itens: itens
      .map(normalizarOpcao)
      .filter(Boolean),

    adicionais: adicionais
      .map(normalizarOpcao)
      .filter(Boolean),
  };
}

function normalizarProduto(documento) {
  const dados = documento.data();

  const preco = Number(dados.preco || 0);

  return {
    id: documento.id,

    nome: String(dados.nome || ""),

    descricao: String(dados.descricao || ""),

    categoria:
      String(dados.categoria || "Outros").trim() ||
      "Outros",

    preco: Number.isFinite(preco) ? preco : 0,

    imagem:
      typeof dados.imagem === "string"
        ? dados.imagem
        : "",

    gruposPersonalizacao:
      Array.isArray(dados.gruposPersonalizacao)
        ? dados.gruposPersonalizacao
            .map(normalizarGrupo)
            .filter(Boolean)
        : [],

    adicionais:
      Array.isArray(dados.adicionais)
        ? dados.adicionais
            .map(normalizarOpcao)
            .filter(Boolean)
        : [],
  };
}

/* ==========================================================
   BUSCAR PRODUTOS NO FIRESTORE
========================================================== */

async function buscarProdutosAtivos() {
  const db = obterFirestoreAdmin();

  const snapshot = await db
    .collection("produtos")
    .orderBy("nome", "asc")
    .get();

  return snapshot.docs
    .filter(
      (documento) =>
        documento.data().ativo !== false,
    )
    .map(normalizarProduto)
    .filter(
      (produto) => produto.nome.length > 0,
    );
}

/* ==========================================================
   AGRUPAMENTO DE CATEGORIAS
========================================================== */

function agruparPorCategoria(produtos) {
  const grupos = new Map();

  produtos.forEach((produto) => {
    const categoria = produto.categoria || "Outros";

    if (!grupos.has(categoria)) {
      grupos.set(categoria, []);
    }

    grupos.get(categoria).push(produto);
  });

  const ordemCategorias = [
    "Hambúrgueres",
    "Cachorros-quentes",
    "Carnes especiais",
    "Frango",
    "Salames e embutidos",
    "Lanches simples",
    "Bebidas",
  ];

  const categoriasExistentes = [...grupos.keys()];

  const categoriasOrdenadas = [
    ...ordemCategorias.filter(
      (categoria) =>
        categoriasExistentes.includes(categoria),
    ),

    ...categoriasExistentes
      .filter(
        (categoria) =>
          !ordemCategorias.includes(categoria),
      )
      .sort(
        (a, b) => a.localeCompare(b, "pt-BR"),
      ),
  ];

  return categoriasOrdenadas.map((categoria) => ({
    categoria,
    produtos: grupos.get(categoria),
  }));
}

/* ==========================================================
   PAYLOAD PARA O CARRINHO EXISTENTE
========================================================== */

function gerarPayloadProduto(produto) {
  return encodeURIComponent(
    JSON.stringify({
      id: produto.id,
      nome: produto.nome,
      descricao: produto.descricao,
      preco: produto.preco,
      categoria: produto.categoria,
      imagem: produto.imagem,

      gruposPersonalizacao:
        produto.gruposPersonalizacao,

      adicionais: produto.adicionais,
    }),
  );
}

/* ==========================================================
   CARD DE PRODUTO
========================================================== */

function renderizarCardProduto(produto, categoria) {
  const nome = escaparHtml(produto.nome);

  const descricao =
    categoria === "Bebidas"
      ? ""
      : escaparHtml(
          produto.descricao ||
          "Sem descrição no momento.",
        );

  const imagem = escaparHtml(produto.imagem || "");

  const payload = gerarPayloadProduto(produto);

  return `
    <div class="col-12 col-md-6 product-col">
      <article class="product-card card border-0">

        ${
          imagem
            ? `
          <div class="product-thumb-wrap">
            <img
              src="${imagem}"
              alt="${nome}"
              class="product-thumb"
              loading="lazy"
              decoding="async"
            >
          </div>
        `
            : ""
        }

        <div class="card-body">
          <div class="product-top">
            <div class="product-content">

              <div class="product-badge">
                <i class="bi bi-stars"></i>
                <span>
                  ${escaparHtml(categoria)}
                </span>
              </div>

              <h4 class="product-title">
                ${nome}
              </h4>

              ${
                descricao
                  ? `
                <p class="product-description">
                  ${descricao}
                </p>
              `
                  : ""
              }

            </div>
          </div>

          <div class="product-bottom">

            <div class="product-price">
              <span class="product-price-label">
                A partir de
              </span>

              <strong class="product-price-value">
                R$ ${produto.preco.toFixed(2)}
              </strong>
            </div>

            <button
              class="btn btn-danger btn-add-product btnAdd"
              data-produto="${payload}"
              type="button"
            >
              <i class="bi bi-plus-lg me-1"></i>
              Adicionar
            </button>

          </div>
        </div>

      </article>
    </div>
  `;
}

/* ==========================================================
   RENDERIZAÇÃO DO CARDÁPIO
========================================================== */

function renderizarMenuHtml(produtos) {
  if (!produtos.length) {
    return `
      <div class="col-12">
        <div class="card border-0 shadow-sm rounded-4">

          <div class="card-body p-4 text-center">

            <div class="mb-3 fs-1">
              🍔
            </div>

            <h3 class="h5 fw-bold mb-2">
              Nenhum produto disponível
            </h3>

            <p class="text-secondary mb-0">
              O cardápio ainda não possui itens ativos.
            </p>

          </div>
        </div>
      </div>
    `;
  }

  return agruparPorCategoria(produtos)
    .map(
      ({ categoria, produtos: produtosDaCategoria }) => `
        <section class="menu-category-section col-12">

          <div class="section-heading d-flex align-items-center justify-content-between mb-3 mt-2">

            <div>
              <h3 class="section-title mb-1">
                ${escaparHtml(categoria)}
              </h3>

              <p class="section-subtitle mb-0">
                ${produtosDaCategoria.length} item(ns)
              </p>
            </div>

          </div>

          <div class="row g-3">

            ${produtosDaCategoria
              .map((produto) =>
                renderizarCardProduto(
                  produto,
                  categoria,
                ),
              )
              .join("")}

          </div>

        </section>
      `,
    )
    .join("");
}

/* ==========================================================
   SCHEMA.ORG - MENU
========================================================== */

function gerarMenuEstruturado(produtos) {
  const secoes = agruparPorCategoria(produtos).map(
    ({ categoria, produtos: produtosDaCategoria }) => ({
      "@type": "MenuSection",

      name: categoria,

      hasMenuItem: produtosDaCategoria.map(
        (produto) => {
          const item = {
            "@type": "MenuItem",

            name: produto.nome,

            offers: {
              "@type": "Offer",
              price: produto.preco.toFixed(2),
              priceCurrency: "BRL",
            },
          };

          if (
            produto.descricao &&
            categoria !== "Bebidas"
          ) {
            item.description = produto.descricao;
          }

          if (produto.imagem) {
            item.image = produto.imagem;
          }

          return item;
        },
      ),
    }),
  );

  return {
    "@type": "Menu",

    "@id": `${SITE_URL}/#menu`,

    name: "Cardápio do Marini Lanches",

    inLanguage: "pt-BR",

    hasMenuSection: secoes,
  };
}

/* ==========================================================
   SERIALIZAÇÃO SEGURA DO JSON-LD
========================================================== */

function serializarJsonLd(dados) {
  return JSON.stringify(dados)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026");
}

function inserirMenuNoSchema(html, produtos) {
  const padrao =
    /(<script type="application\/ld\+json">)([\s\S]*?)(<\/script>)/i;

  const correspondencia = html.match(padrao);

  if (!correspondencia) {
    throw new Error(
      "Schema Restaurant não encontrado no HTML base.",
    );
  }

  const restaurant = JSON.parse(
    correspondencia[2],
  );

  if (produtos.length) {
    restaurant.hasMenu =
      gerarMenuEstruturado(produtos);
  } else {
    delete restaurant.hasMenu;
  }

  const scriptAtualizado = `
    ${correspondencia[1]}
    ${serializarJsonLd(restaurant)}
    ${correspondencia[3]}
  `;

  return html.replace(
    padrao,
    scriptAtualizado,
  );
}

/* ==========================================================
   RESPOSTA HTTP
========================================================== */

function responderHtml(res, html, cacheControl) {
  res.statusCode = 200;

  res.setHeader(
    "Content-Type",
    "text/html; charset=utf-8",
  );

  res.setHeader(
    "X-Content-Type-Options",
    "nosniff",
  );

  res.setHeader(
    "Cache-Control",
    cacheControl,
  );

  res.end(html);
}

/* ==========================================================
   HANDLER VERCEL
========================================================== */

module.exports = async function handler(req, res) {
  if (
    req.method !== "GET" &&
    req.method !== "HEAD"
  ) {
    res.setHeader("Allow", "GET, HEAD");

    res.status(405).end("Method Not Allowed");

    return;
  }

  let htmlBase = "";

  try {
    htmlBase = fs.readFileSync(
      TEMPLATE_PATH,
      "utf8",
    );

    if (!htmlBase.includes(MENU_MARKER)) {
      throw new Error(
        "Marcador SSR do cardápio não encontrado no template.",
      );
    }

    const produtos = await buscarProdutosAtivos();

    const htmlComProdutos = htmlBase.replace(
      MENU_MARKER,
      renderizarMenuHtml(produtos),
    );

    const htmlFinal = inserirMenuNoSchema(
      htmlComProdutos,
      produtos,
    );

    responderHtml(
      res,
      req.method === "HEAD" ? "" : htmlFinal,
      "public, s-maxage=30, stale-while-revalidate=60",
    );

  } catch (erro) {
    console.error(
      "[SEO SSR] Não foi possível gerar o HTML inicial:",
      erro?.message || erro,
    );

    if (!htmlBase) {
      try {
        htmlBase = fs.readFileSync(
          TEMPLATE_PATH,
          "utf8",
        );
      } catch (erroTemplate) {
        console.error(
          "[SEO SSR] Template HTML indisponível:",
          erroTemplate?.message || erroTemplate,
        );
      }
    }

    if (htmlBase) {
      const htmlFallback = htmlBase.replace(
        MENU_MARKER,
        "",
      );

      responderHtml(
        res,
        req.method === "HEAD" ? "" : htmlFallback,
        "no-store",
      );

      return;
    }

    res.status(500).end(
      "Não foi possível carregar a página.",
    );
  }
};