import { auth } from "./firebase.js";
import { signInAnonymously } from "https://www.gstatic.com/firebasejs/12.19.0/firebase-auth.js";

export async function garantirClienteAuth() {
  const usuarioAtual = auth.currentUser;

  /*
   * Nunca criar uma sessão anônima dentro do painel administrativo.
   * O painel deve permanecer autenticado com a conta admin.
   */
  const caminhoAtual = window.location.pathname || "";

  const estaNoAdmin =
    caminhoAtual === "/admin" || caminhoAtual.startsWith("/admin/");

  if (estaNoAdmin) {
    if (!usuarioAtual) {
      throw new Error("CLIENTE_AUTH_BLOQUEADO_NO_ADMIN");
    }

    const tokenResult = await usuarioAtual.getIdTokenResult();

    if (tokenResult.claims.admin === true) {
      throw new Error("CLIENTE_AUTH_CHAMADO_COM_USUARIO_ADMIN");
    }

    throw new Error("USUARIO_CLIENTE_INVALIDO_NO_ADMIN");
  }

  /*
   * Fora do painel, mantém o comportamento normal do cliente.
   */
  if (usuarioAtual) {
    return usuarioAtual;
  }

  const resultado = await signInAnonymously(auth);

  return resultado.user;
}
