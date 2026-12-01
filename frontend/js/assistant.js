import { el, normalize, announce, prefersReducedMotion } from './ui.js';
import { state, signById } from './state.js';
import { api } from './api.js';
import { openSignDialog } from './dictionary.js';
import { createAvatar, createFaceIcon } from './avatar.js';

const QUICK = ['Oi', 'Tchau', 'Sim', 'Não', 'Como se diz obrigado?', 'Água'];
const MAX_SIGNED = 3;

/** Resposta sem IA: procura palavras da mensagem no catálogo de sinais do app. */
function localAnswer(message) {
  const text = ` ${normalize(message).replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ')} `;
  const found = [];
  for (const sign of state.signs) {
    const names = sign.word.split('/').map((part) => normalize(part.replace(/\(.*?\)/g, '').replace(/[?!]/g, '')));
    if (names.some((name) => name && text.includes(` ${name} `))) found.push(sign);
  }
  const signs = found.slice(0, MAX_SIGNED).map((s) => s.id);
  if (found.length === 0) {
    return {
      reply: 'Ainda não tenho esse sinal no app. Você pode soletrar a palavra na aba Alfabeto ou procurar no Dicionário. Para frases completas, peça ajuda a um intérprete de Libras.',
      signs
    };
  }
  const names = found.slice(0, MAX_SIGNED).map((s) => s.word).join(', ');
  return { reply: `Encontrei: ${names}. Toque em “Ver sinal” para ler como fazer.`, signs };
}

export function initAssistant() {
  const history = []; // { role, content }, últimas mensagens
  let open = false;
  let busy = false;
  let greeted = false;

  const launcher = el(
    'button',
    { type: 'button', class: 'lia-launcher', 'aria-expanded': 'false', 'aria-controls': 'lia-panel', 'aria-label': 'Conversar com a Lia, assistente de Libras' },
    createFaceIcon(),
    el('span', { class: 'lia-launcher-text', text: 'Lia' })
  );

  const stage = el('div', { class: 'lia-stage' });
  const caption = el('p', { class: 'lia-caption', 'aria-hidden': 'true' });
  const log = el('div', { class: 'lia-log', role: 'log', 'aria-live': 'polite', 'aria-label': 'Conversa com a Lia', tabindex: '0' });
  const input = el('input', { id: 'lia-input', type: 'text', maxlength: '500', autocomplete: 'off', placeholder: 'Escreva uma palavra ou frase' });
  const sendBtn = el('button', { type: 'submit', class: 'btn btn-primary', text: 'Enviar' });
  const signToggle = el('input', { id: 'lia-sign-toggle', type: 'checkbox', checked: true });
  const closeBtn = el('button', { type: 'button', class: 'btn', text: 'Fechar', 'aria-label': 'Fechar a conversa com a Lia' });
  const chips = el(
    'div',
    { class: 'lia-chips', role: 'group', 'aria-label': 'Mensagens rápidas' },
    ...QUICK.map((q) => el('button', { type: 'button', class: 'chip-btn', text: q, onclick: () => send(q) }))
  );

  const form = el(
    'form',
    { class: 'lia-form', novalidate: true },
    el('label', { class: 'sr-only', for: 'lia-input', text: 'Mensagem para a Lia' }),
    input,
    sendBtn
  );

  const panel = el(
    'section',
    { id: 'lia-panel', class: 'lia-panel', role: 'dialog', 'aria-labelledby': 'lia-title', hidden: true },
    el('div', { class: 'lia-head' }, el('h2', { id: 'lia-title', text: 'Lia, assistente de Libras' }), closeBtn),
    stage,
    caption,
    el('p', { class: 'lia-note', text: 'Ela sinaliza Oi, Tchau, Sim e Não em animações de demonstração, que ainda não foram revisadas por intérpretes. Os outros sinais aparecem em texto no dicionário.' }),
    log,
    chips,
    form,
    el('label', { class: 'choice', for: 'lia-sign-toggle' }, signToggle, 'A Lia sinaliza as respostas')
  );

  document.body.append(launcher, panel);

  const avatar = createAvatar(stage, { reducedMotion: prefersReducedMotion });

  function addMessage(role, text, signIds = []) {
    const bubble = el('div', { class: `lia-msg ${role}` }, el('span', { class: 'lia-who', text: role === 'user' ? 'Você' : 'Lia' }), el('p', { text }));
    const actions = signIds.map(signById).filter(Boolean);
    if (actions.length) {
      const row = el('div', { class: 'lia-actions' });
      for (const sign of actions) {
        row.append(el('button', { type: 'button', class: 'btn', text: `Ver sinal: ${sign.word}`, onclick: () => openSignDialog(sign.id) }));
        if (avatar.hasMotion(sign.id)) {
          row.append(el('button', { type: 'button', class: 'btn', text: `▶ Lia sinaliza: ${sign.word}`, onclick: () => signOne(sign) }));
        }
      }
      bubble.append(row);
    }
    log.append(bubble);
    log.scrollTop = log.scrollHeight;
    return bubble;
  }

  async function signOne(sign) {
    caption.textContent = `Lia sinalizando: ${sign.word} (demonstração)`;
    announce(`Lia está sinalizando ${sign.word}.`);
    await avatar.play(avatar.motion(sign.id));
    caption.textContent = '';
  }

  async function signAll(signIds) {
    const playable = signIds.map(signById).filter((s) => s && avatar.hasMotion(s.id)).slice(0, MAX_SIGNED);
    for (const sign of playable) await signOne(sign);
  }

  async function getAnswer(message) {
    if (api.online) {
      try {
        const answer = await api.askAssistant(message, history.slice(-6));
        if (answer && typeof answer.reply === 'string') {
          return { reply: answer.reply, signs: (answer.signs || []).filter((id) => signById(id)), source: 'ia' };
        }
      } catch {
        /* sem IA ou sem servidor: usa a resposta local abaixo */
      }
    }
    return { ...localAnswer(message), source: 'local' };
  }

  async function send(raw) {
    const message = String(raw ?? '').trim();
    if (!message || busy) return;
    busy = true;
    sendBtn.disabled = true;
    input.value = '';
    addMessage('user', message);
    const thinking = addMessage('lia', 'Pensando…');
    caption.textContent = 'Lia está pensando…';

    const answer = await getAnswer(message);
    thinking.remove();
    history.push({ role: 'user', content: message }, { role: 'assistant', content: answer.reply });
    history.splice(0, Math.max(0, history.length - 6));

    addMessage('lia', answer.reply, answer.signs);
    caption.textContent = '';
    avatar.setTalking(true);
    const talkMs = Math.min(3000, 400 + answer.reply.length * 22);
    await new Promise((resolve) => setTimeout(resolve, talkMs));
    avatar.setTalking(false);

    if (signToggle.checked) await signAll(answer.signs);

    busy = false;
    sendBtn.disabled = false;
    input.focus();
  }

  function setOpen(next) {
    open = next;
    panel.hidden = !open;
    launcher.setAttribute('aria-expanded', String(open));
    if (open) {
      if (!greeted) {
        greeted = true;
        addMessage('lia', 'Oi! Eu sou a Lia. Escreva uma palavra ou frase e eu mostro o sinal, quando eu souber. Tudo o que eu disser também aparece em texto.', ['oi']);
        if (signToggle.checked) avatar.play(avatar.motion('oi'));
      }
      input.focus();
    } else {
      avatar.stop();
      avatar.setTalking(false);
      caption.textContent = '';
      launcher.focus();
    }
  }

  launcher.addEventListener('click', () => setOpen(!open));
  closeBtn.addEventListener('click', () => setOpen(false));
  panel.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      event.stopPropagation();
      setOpen(false);
    }
  });
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    send(input.value);
  });
  signToggle.addEventListener('change', () => {
    if (!signToggle.checked) avatar.stop();
  });
}
