import { db } from "./firebase.js";
import {
  collection,
  query,
  orderBy,
  onSnapshot,
} from "https://www.gstatic.com/firebasejs/12.19.0/firebase-firestore.js";

const produtosRef = collection(db, "produtos");

export function ouvirProdutos(callback, onError) {
  const q = query(produtosRef, orderBy("nome", "asc"));

  return onSnapshot(
    q,
    (snapshot) => {
      const produtos = [];

      snapshot.forEach((docItem) => {
        produtos.push({
          id: docItem.id,
          ...docItem.data(),
        });
      });

      callback(produtos);
    },
    (erro) => {
      console.error("Erro ao ouvir produtos:", erro);
      onError?.(erro);
    },
  );
}
