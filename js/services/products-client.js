import { ouvirProdutos } from "./products-listener.js";

function formatarMoeda(valor) {
  return Number(valor || 0).toFixed(2);
}

function escaparHtml(texto = "") {
  return String(texto)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

let produtosCache = [];
let resolverProdutosIniciais;

const produtosIniciais = new Promise((resolve) => {
  resolverProdutosIniciais = resolve;
});

export async function aguardarProdutosIniciais() {
  return produtosIniciais;
}

let termoBusca = "";

/* ==========================================================
   CLIENTE: CARREGAR PRODUTOS NA TELA
========================================================== */

export async function loadProducts() {
  ouvirProdutos(
    (produtos) => {
      produtosCache = produtos.filter((p) => p.ativo !== false);
      aplicarBusca();

      if (resolverProdutosIniciais) {
        resolverProdutosIniciais({ produtos: produtosCache });
        resolverProdutosIniciais = null;
      }
    },
    (error) => {
      if (resolverProdutosIniciais) {
        resolverProdutosIniciais({ error });
        resolverProdutosIniciais = null;
      }
    },
  );

  const inputBusca = document.getElementById("buscarProduto");

  inputBusca?.addEventListener("input", (e) => {
    termoBusca = e.target.value;

    aplicarBusca();
  });
}

function renderizarProdutos(produtos = produtosCache) {
  const container = document.getElementById("produtos");
  if (!container) return;

  if (!produtos.length) {
    container.innerHTML = `
      <div class="col-12">
        <div class="card border-0 shadow-sm rounded-4">
          <div class="card-body p-4 text-center">
            <div class="mb-3 fs-1">🍔</div>
            <h3 class="h5 fw-bold mb-2">Nenhum produto disponível</h3>
            <p class="text-secondary mb-0">
              O cardápio ainda não possui itens ativos.
            </p>
          </div>
        </div>
      </div>
    `;
    return;
  }

  const ordemCategorias = [
    "Hambúrgueres",
    "Cachorros-quentes",
    "Carnes especiais",
    "Frango",
    "Salames e embutidos",
    "Lanches simples",
    "Bebidas",
  ];

  const grupos = {};

  produtos.forEach((produto) => {
    const categoria = (produto.categoria || "Outros").trim();

    if (!grupos[categoria]) {
      grupos[categoria] = [];
    }

    grupos[categoria].push(produto);
  });

  const categoriasExistentes = Object.keys(grupos);

  const categoriasOrdenadas = [
    ...ordemCategorias.filter((cat) => categoriasExistentes.includes(cat)),
    ...categoriasExistentes
      .filter((cat) => !ordemCategorias.includes(cat))
      .sort((a, b) => a.localeCompare(b, "pt-BR")),
  ];

  container.innerHTML = categoriasOrdenadas
    .map((categoria) => {
      const produtosDaCategoria = grupos[categoria];

      return `
      <section class="menu-category-section col-12">
        <div class="section-heading d-flex align-items-center justify-content-between mb-3 mt-2">
          <div>
            <h3 class="section-title mb-1">${escaparHtml(categoria)}</h3>
            <p class="section-subtitle mb-0">
              ${produtosDaCategoria.length} item(ns)
            </p>
          </div>
        </div>

        <div class="row g-3">
          ${produtosDaCategoria
            .map((p) => {
              const nome = escaparHtml(p.nome || "");
              const descricao =
                categoria === "Bebidas"
                  ? ""
                  : escaparHtml(p.descricao || "Sem descrição no momento.");
              const preco = Number(p.preco || 0);
              const imagem = escaparHtml(p.imagem || "");
              const produtoPayload = encodeURIComponent(
                JSON.stringify({
                  id: p.id,
                  nome: p.nome || "",
                  descricao: p.descricao || "",
                  preco: Number(p.preco || 0),
                  categoria: p.categoria || "",
                  imagem: p.imagem || "",
                  gruposPersonalizacao: Array.isArray(p.gruposPersonalizacao)
                    ? p.gruposPersonalizacao
                    : [],
                  adicionais: Array.isArray(p.adicionais) ? p.adicionais : [],
                }),
              );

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
                          <span>${escaparHtml(categoria)}</span>
                        </div>

                        <h4 class="product-title">${nome}</h4>
                        ${descricao ? `<p class="product-description">${descricao}</p>` : ""}
                      </div>
                    </div>

                    <div class="product-bottom">
                      <div class="product-price">
                        <span class="product-price-label">A partir de</span>
                        <strong class="product-price-value">R$ ${formatarMoeda(preco)}</strong>
                      </div>

                      <button
                        class="btn btn-danger btn-add-product btnAdd"
                        data-produto="${produtoPayload}"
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
            })
            .join("")}
        </div>
      </section>
    `;
    })
    .join("");
}

function aplicarBusca() {
  const termo = termoBusca.trim().toLowerCase();

  const lista = !termo
    ? produtosCache
    : produtosCache.filter((produto) => {
        const nome = (produto.nome || "").toLowerCase();

        const descricao = (produto.descricao || "").toLowerCase();

        const categoria = (produto.categoria || "").toLowerCase();

        return (
          nome.includes(termo) ||
          descricao.includes(termo) ||
          categoria.includes(termo)
        );
      });

  renderizarProdutos(lista);

  document
    .getElementById("nenhumProdutoEncontrado")
    ?.classList.toggle("d-none", lista.length > 0);
}

