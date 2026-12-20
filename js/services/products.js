import { db } from "./firebase.js";

import {
  collection,
  addDoc,
  updateDoc,
  deleteDoc,
  getDoc,
  getDocs,
  doc,
  query,
  orderBy,
  serverTimestamp,
  increment,
  limit,
} from "https://www.gstatic.com/firebasejs/12.19.0/firebase-firestore.js";

/* ==========================================================
   MESA FÁCIL
   PRODUCTS SERVICE
========================================================== */

const produtosRef = collection(db, "produtos");

/* ==========================================================
   CLOUDINARY
========================================================== */

const CLOUDINARY_CLOUD_NAME = "mikxwjs6";
const CLOUDINARY_UPLOAD_PRESET = "jyen9l3f";
const CLOUDINARY_UPLOAD_URL = `https://api.cloudinary.com/v1_1/${CLOUDINARY_CLOUD_NAME}/image/upload`;

/* ==========================================================
   HELPERS
========================================================== */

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

function gerarNomeSeguroArquivo(nome = "") {
  return String(nome)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^\w\s-]/g, "")
    .trim()
    .replace(/\s+/g, "-")
    .toLowerCase();
}

/* ==========================================================
   CLOUDINARY UPLOAD
========================================================== */

export async function uploadImagemProduto(arquivo, nomeProduto = "produto") {
  try {
    if (!arquivo) {
      return {
        url: "",
        publicId: "",
      };
    }

    const formData = new FormData();

    formData.append("file", arquivo);
    formData.append("upload_preset", CLOUDINARY_UPLOAD_PRESET);
    formData.append("folder", "mesa-facil/produtos");
    formData.append(
      "public_id",
      `${gerarNomeSeguroArquivo(nomeProduto)}-${Date.now()}`,
    );

    const response = await fetch(CLOUDINARY_UPLOAD_URL, {
      method: "POST",
      body: formData,
    });

    const data = await response.json();

    if (!response.ok) {
      console.error("Erro Cloudinary:", data);
      throw new Error(
        data?.error?.message || "Falha ao enviar imagem para o Cloudinary.",
      );
    }

    return {
      url: data.secure_url || "",
      publicId: data.public_id || "",
    };
  } catch (erro) {
    console.error("Erro ao fazer upload da imagem do produto:", erro);
    throw erro;
  }
}

/* ==========================================================
   CRIAR PRODUTO
========================================================== */

export async function criarProduto(dados) {
  try {
    let imagem = "";
    let imagemPublicId = "";

    if (dados.imagemFile instanceof File) {
      const upload = await uploadImagemProduto(
        dados.imagemFile,
        dados.nome || "produto",
      );

      imagem = upload.url;
      imagemPublicId = upload.publicId;
    } else {
      imagem = dados.imagem || "";
      imagemPublicId = dados.imagemPublicId || "";
    }

    const produto = {
      nome: dados.nome || "",
      descricao: dados.descricao || "",
      preco: Number(dados.preco || 0),
      categoria: dados.categoria || "",
      imagem,
      imagemPublicId,
      ativo: dados.ativo ?? true,
      vendas: Number(dados.vendas || 0),
      gruposPersonalizacao: Array.isArray(dados.gruposPersonalizacao)
        ? dados.gruposPersonalizacao
        : [],
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    return await addDoc(produtosRef, produto);
  } catch (erro) {
    console.error("Erro ao criar produto:", erro);
    throw erro;
  }
}

/* ==========================================================
   EDITAR PRODUTO
========================================================== */

export async function editarProduto(id, dados) {
  try {
    const produtoAtual = await buscarProduto(id);

    if (!produtoAtual) {
      throw new Error("Produto não encontrado para edição.");
    }

    const updatePayload = {
      nome: dados.nome ?? produtoAtual.nome ?? "",
      descricao: dados.descricao ?? produtoAtual.descricao ?? "",
      preco: Number(dados.preco ?? produtoAtual.preco ?? 0),
      categoria: dados.categoria ?? produtoAtual.categoria ?? "",
      gruposPersonalizacao: Array.isArray(dados.gruposPersonalizacao)
        ? dados.gruposPersonalizacao
        : produtoAtual.gruposPersonalizacao || [],
      updatedAt: serverTimestamp(),
    };

    if (dados.imagemFile instanceof File) {
      const upload = await uploadImagemProduto(
        dados.imagemFile,
        dados.nome || produtoAtual.nome || "produto",
      );

      updatePayload.imagem = upload.url;
      updatePayload.imagemPublicId = upload.publicId;
    }

    await updateDoc(doc(db, "produtos", id), updatePayload);
  } catch (erro) {
    console.error("Erro ao editar produto:", erro);
    throw erro;
  }
}

/* ==========================================================
   EXCLUIR PRODUTO
========================================================== */

export async function excluirProduto(id) {
  try {
    await deleteDoc(doc(db, "produtos", id));
  } catch (erro) {
    console.error("Erro ao excluir produto:", erro);
    throw erro;
  }
}

export async function alterarStatusProduto(id, ativo) {
  try {
    await updateDoc(doc(db, "produtos", id), {
      ativo,
      updatedAt: serverTimestamp(),
    });
  } catch (erro) {
    console.error("Erro ao alterar status do produto:", erro);
    throw erro;
  }
}

/* ==========================================================
   BUSCAR PRODUTO
========================================================== */

export async function buscarProduto(id) {
  try {
    const produto = await getDoc(doc(db, "produtos", id));

    if (!produto.exists()) {
      return null;
    }

    return {
      id: produto.id,
      ...produto.data(),
    };
  } catch (erro) {
    console.error("Erro ao buscar produto:", erro);
    throw erro;
  }
}

/* ==========================================================
   LISTAR PRODUTOS
========================================================== */

export async function listarProdutos() {
  try {
    const q = query(produtosRef, orderBy("nome", "asc"));
    const snap = await getDocs(q);

    const produtos = [];

    snap.forEach((docItem) => {
      const data = docItem.data();

      if (data.ativo === false) return;

      produtos.push({
        id: docItem.id,
        ...data,
      });
    });

    return produtos;
  } catch (erro) {
    console.error("Erro ao listar produtos:", erro);
    throw erro;
  }
}

export { ouvirProdutos } from "./products-listener.js";

/* ==========================================================
   INCREMENTAR VENDAS DOS PRODUTOS
========================================================== */

export async function incrementarVendasProdutos(itens = []) {
  try {
    if (!Array.isArray(itens) || !itens.length) return;

    const atualizacoes = itens
      .filter((item) => item?.produtoId)
      .map((item) => {
        const quantidade = Number(item.quantidade || 1);

        return updateDoc(doc(db, "produtos", item.produtoId), {
          vendas: increment(quantidade),
          updatedAt: serverTimestamp(),
        });
      });

    await Promise.all(atualizacoes);
  } catch (erro) {
    console.error("Erro ao incrementar vendas dos produtos:", erro);
    throw erro;
  }
}

/* ==========================================================
   LISTAR PRODUTOS MAIS VENDIDOS
========================================================== */

export async function listarProdutosMaisVendidos(limite = 3) {
  try {
    const q = query(
      produtosRef,
      orderBy("vendas", "desc"),
      orderBy("nome", "asc"),
      limit(limite),
    );

    const snap = await getDocs(q);

    const produtos = [];

    snap.forEach((docItem) => {
      const data = docItem.data();

      if (data.ativo === false) return;

      produtos.push({
        id: docItem.id,
        ...data,
      });
    });

    return produtos;
  } catch (erro) {
    console.error("Erro ao listar produtos mais vendidos:", erro);
    throw erro;
  }
}

