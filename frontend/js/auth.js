import { $, announce, openDialog, closeDialog, wireDialog } from './ui.js';
import { api } from './api.js';
import { state, emit } from './state.js';

/** Conta opcional: o app abre normal; entrar só serve para guardar favoritos e pontuações na nuvem. */
export function initAuth() {
  const dialog = $('#auth-dialog');
  wireDialog(dialog);

  const guestPanel = $('#auth-guest');
  const userPanel = $('#auth-user');
  const form = $('#auth-form');
  const nameField = $('#auth-name-field');
  const nameInput = $('#auth-name');
  const emailInput = $('#auth-email');
  const passwordInput = $('#auth-password');
  const passwordHint = $('#auth-password-hint');
  const status = $('#auth-status');
  const submit = $('#auth-submit');
  const tabLogin = $('#auth-tab-login');
  const tabRegister = $('#auth-tab-register');
  const userStatus = $('#auth-user-status');
  const deleteBtn = $('#auth-delete');

  let mode = 'login';
  let busy = false;
  let confirmingDelete = false;

  const setStatus = (node, text, kind) => {
    node.textContent = text;
    node.className = `form-status${kind ? ` is-${kind}` : ''}`;
  };

  function setMode(next) {
    mode = next;
    const register = mode === 'register';
    tabLogin.setAttribute('aria-pressed', String(!register));
    tabRegister.setAttribute('aria-pressed', String(register));
    nameField.hidden = !register;
    passwordHint.hidden = !register;
    passwordInput.autocomplete = register ? 'new-password' : 'current-password';
    submit.textContent = register ? 'Criar conta' : 'Entrar';
    setStatus(status, '');
  }

  function refresh() {
    const user = api.account;
    guestPanel.hidden = Boolean(user);
    userPanel.hidden = !user;
    $('#auth-title').textContent = user ? 'Minha conta' : 'Entrar ou criar conta';
    $('#auth-offline').hidden = api.online || Boolean(user);

    $('#acct-open').textContent = user ? `Conta: ${user.name.split(' ')[0]}` : 'Entrar ou criar conta';

    $('#acct-prompt-text').textContent = user
      ? `Você entrou como ${user.name}. Seus favoritos e pontuações estão salvos na sua conta.`
      : 'Você está usando o app sem conta. Seus favoritos e pontuações ficam neste aparelho.';
    $('#acct-open-progress').textContent = user ? 'Minha conta' : 'Criar conta ou entrar';
    $('#acct-open-progress').classList.toggle('btn-primary', !user);

    if (user) {
      $('#auth-user-name').textContent = user.name;
      $('#auth-user-email').textContent = user.email;
    }
  }

  function resetDelete() {
    confirmingDelete = false;
    deleteBtn.textContent = 'Excluir minha conta';
    setStatus(userStatus, '');
  }

  /** Depois de entrar ou sair, recarrega os dados da conta (ou do aparelho). */
  async function reloadData() {
    state.favorites = new Set(await api.loadFavorites());
    state.attempts = await api.loadAttempts();
    emit('favorites', {});
    emit('progress');
  }

  function open() {
    resetDelete();
    setStatus(status, '');
    form.reset();
    setMode('login');
    refresh();
    openDialog(dialog);
    (api.account ? $('#auth-logout') : emailInput).focus();
  }

  $('#acct-open').addEventListener('click', open);
  $('#acct-open-progress').addEventListener('click', open);
  tabLogin.addEventListener('click', () => setMode('login'));
  tabRegister.addEventListener('click', () => setMode('register'));

  $('#auth-show').addEventListener('change', (event) => {
    passwordInput.type = event.target.checked ? 'text' : 'password';
  });

  function validate() {
    const email = emailInput.value.trim();
    if (mode === 'register' && nameInput.value.trim().length < 2) return ['Digite seu nome.', nameInput];
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return ['Digite um e-mail válido.', emailInput];
    if (!passwordInput.value) return ['Digite a senha.', passwordInput];
    if (mode === 'register' && passwordInput.value.length < 8) return ['A senha precisa ter pelo menos 8 caracteres.', passwordInput];
    return null;
  }

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (busy) return;
    const problem = validate();
    if (problem) {
      setStatus(status, problem[0], 'error');
      problem[1].focus();
      return;
    }
    if (!api.online) {
      $('#auth-offline').hidden = false;
      setStatus(status, 'Sem conexão com o servidor. Tente de novo quando estiver conectado.', 'error');
      return;
    }

    busy = true;
    submit.disabled = true;
    setStatus(status, mode === 'register' ? 'Criando sua conta…' : 'Entrando…');
    try {
      const credentials = { email: emailInput.value.trim(), password: passwordInput.value };
      const user =
        mode === 'register' ? await api.register({ ...credentials, name: nameInput.value.trim() }) : await api.login(credentials);
      form.reset();
      await reloadData();
      refresh();
      closeDialog(dialog);
      announce(mode === 'register' ? `Conta criada. Você entrou como ${user.name}.` : `Você entrou como ${user.name}.`);
    } catch (error) {
      const message = error.serverMessage || (error.status ? 'Não foi possível concluir. Tente de novo.' : 'Não foi possível falar com o servidor. Tente de novo.');
      setStatus(status, message, 'error');
    } finally {
      busy = false;
      submit.disabled = false;
    }
  });

  $('#auth-logout').addEventListener('click', async () => {
    await api.logout();
    await reloadData();
    refresh();
    closeDialog(dialog);
    announce('Você saiu da conta. Os dados dela ficam salvos no servidor.');
  });

  // Exclusão em dois toques, para não apagar por engano.
  deleteBtn.addEventListener('click', async () => {
    if (!confirmingDelete) {
      confirmingDelete = true;
      deleteBtn.textContent = 'Confirmar exclusão da conta';
      setStatus(userStatus, 'Isso apaga sua conta, favoritos e pontuações salvos no servidor. Não dá para desfazer. Toque de novo para confirmar.', 'error');
      return;
    }
    deleteBtn.disabled = true;
    try {
      await api.deleteAccount();
      await reloadData();
      resetDelete();
      refresh();
      closeDialog(dialog);
      announce('Conta excluída.');
    } catch (error) {
      confirmingDelete = false;
      deleteBtn.textContent = 'Excluir minha conta';
      setStatus(userStatus, error.serverMessage || 'Não foi possível excluir agora. Tente de novo.', 'error');
    } finally {
      deleteBtn.disabled = false;
    }
  });

  dialog.addEventListener('close', resetDelete);

  // Se o servidor recusar o login guardado (expirou, conta apagada), volta ao modo sem conta.
  api.onUnauthorized = async () => {
    await reloadData();
    refresh();
    announce('Sua sessão terminou. Entre de novo se quiser continuar com a conta.', { assertive: true });
  };

  setMode('login');
  refresh();
}
