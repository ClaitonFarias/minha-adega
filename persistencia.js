import { onAuthStateChanged, signInWithEmailAndPassword, signOut } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import { collection, doc, setDoc, onSnapshot } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";
import { auth, db } from "./firebase.js";
import { migrarPrimeiroLogin, mesclarPorAtualizadoEm, mensagemErroLogin, estadoSemConfirmacaoDoServidor, estadoAoReavaliarRede, estadoAoFalharListener, ESTADO } from "./sincronizacao.js";

const NOME_DO_APP = "adega";
const CHAVES = ["adega_oeni_clone", "adega_uvas_custom"];
const SUFIXO_ATUALIZADO_EM = ":atualizadoEm";
const CHAVE_UID_SINCRONIZADO = `${NOME_DO_APP}:uidSincronizado`;
const CHAVE_LOCAL_ANTES_DA_MIGRACAO = `${NOME_DO_APP}:localAntesDaMigracao`;
const EVENTO_LOCAL_ALTERADO = "adega:local-alterado";
const EVENTO_CONTA = "adega:conta";

let uidAtual = null;
let usuario = null;
let estado = ESTADO.LOCAL;

const mudarEstado = (novoEstado) => {
  estado = novoEstado;
  window.dispatchEvent(new CustomEvent(EVENTO_CONTA, { detail: { usuario, estado } }));
};

const lerDocumentoLocal = (chave) => {
  try {
    const texto = localStorage.getItem(chave);
    if (!texto) return undefined;
    return { valor: JSON.parse(texto), atualizadoEm: Number(localStorage.getItem(chave + SUFIXO_ATUALIZADO_EM)) || 0 };
  } catch {
    return undefined;
  }
};

const lerEstadoLocal = () =>
  Object.fromEntries(CHAVES.map((chave) => [chave, lerDocumentoLocal(chave)]).filter(([, documento]) => documento));

const aplicarNoLocal = (documentos) => {
  const chaves = Object.keys(documentos);
  if (chaves.length === 0) return;
  for (const chave of chaves) {
    localStorage.setItem(chave, JSON.stringify(documentos[chave].valor));
    localStorage.setItem(chave + SUFIXO_ATUALIZADO_EM, String(documentos[chave].atualizadoEm));
  }
  window.dispatchEvent(new CustomEvent(EVENTO_LOCAL_ALTERADO, { detail: chaves }));
};

const enviarParaNuvem = (chave, { valor, atualizadoEm }) => {
  // Firestore rejeita undefined; o ciclo JSON remove
  const documento = { valor: JSON.parse(JSON.stringify(valor ?? null)), atualizadoEm: atualizadoEm || Date.now() };
  setDoc(doc(db, "users", uidAtual, NOME_DO_APP, chave), documento).catch(() => mudarEstado(ESTADO.ERRO));
};

const enviarVarios = (documentos) =>
  Object.entries(documentos).forEach(([chave, documento]) => enviarParaNuvem(chave, documento));

const guardarLocalPreservado = (localPreservado) => {
  if (Object.keys(localPreservado).length === 0) return;
  localStorage.setItem(CHAVE_LOCAL_ANTES_DA_MIGRACAO, JSON.stringify(localPreservado));
};

const iniciarSincronizacao = (uid) => {
  let primeiraVez = localStorage.getItem(CHAVE_UID_SINCRONIZADO) !== uid;

  const aoReceberSnapshot = (snapshot) => {
    // Cache incompleto parece "nuvem vazia": decidir mescla com ele sobrescreveria a nuvem
    if (snapshot.metadata.fromCache) return mudarEstado(estadoSemConfirmacaoDoServidor(navigator.onLine));

    const nuvem = Object.fromEntries(snapshot.docs.map((d) => [d.id, d.data()]));
    const local = lerEstadoLocal();
    const plano = primeiraVez ? migrarPrimeiroLogin(local, nuvem) : mesclarPorAtualizadoEm(local, nuvem);

    guardarLocalPreservado(plano.localPreservado ?? {});
    aplicarNoLocal(plano.paraLocal);
    enviarVarios(plano.paraNuvem);
    localStorage.setItem(CHAVE_UID_SINCRONIZADO, uid);
    primeiraVez = false;
    mudarEstado(ESTADO.SINCRONIZADO);
  };

  // Sem includeMetadataChanges, o SDK não emite evento quando só fromCache passa de true para false
  return onSnapshot(
    collection(db, "users", uid, NOME_DO_APP),
    { includeMetadataChanges: true },
    aoReceberSnapshot,
    (erro) => mudarEstado(estadoAoFalharListener(erro.code, navigator.onLine))
  );
};

let encerrarSincronizacao = () => {};

onAuthStateChanged(auth, (user) => {
  encerrarSincronizacao();
  encerrarSincronizacao = () => {};
  uidAtual = user?.uid ?? null;
  usuario = user ? { email: user.email } : null;
  if (!user) return mudarEstado(ESTADO.LOCAL);
  mudarEstado(ESTADO.SINCRONIZANDO);
  encerrarSincronizacao = iniciarSincronizacao(user.uid);
});

window.addEventListener("offline", () => uidAtual && mudarEstado(ESTADO.OFFLINE));
// iOS standalone pode reabrir com estado velho: reavalia ao voltar rede/foco
const reavaliarRede = () => uidAtual && mudarEstado(estadoAoReavaliarRede(estado, navigator.onLine));
window.addEventListener("online", reavaliarRede);
document.addEventListener("visibilitychange", reavaliarRede);

window.adegaNuvem = {
  ESTADO,
  estadoAtual: () => ({ usuario, estado }),
  enviar: (chave, valor, atualizadoEm) => uidAtual && enviarParaNuvem(chave, { valor, atualizadoEm }),
  entrar: async (email, senha) => {
    try {
      await signInWithEmailAndPassword(auth, email, senha);
    } catch (erro) {
      throw new Error(mensagemErroLogin(erro.code));
    }
  },
  sair: () => signOut(auth),
};
window.dispatchEvent(new CustomEvent(EVENTO_CONTA, { detail: { usuario, estado } }));
