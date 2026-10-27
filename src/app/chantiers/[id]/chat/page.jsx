'use client';

import { use, useEffect, useRef, useState, useCallback } from 'react';
import { useSession } from 'next-auth/react';
import { Send, MessageCircle } from 'lucide-react';
import { Alerte, Chargement, EnTetePage } from '../../../components/app/AppKit';

function fmtHeure(d) {
  return new Date(d).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
}

function fmtDateLabel(d) {
  return new Date(d).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
}

function isSameDay(a, b) {
  const da = new Date(a), db = new Date(b);
  return da.getFullYear() === db.getFullYear()
    && da.getMonth() === db.getMonth()
    && da.getDate() === db.getDate();
}

export default function ChatPage({ params: paramsPromise }) {
  const params   = use(paramsPromise);
  const id       = params.id;
  const { data: session, status } = useSession();

  const [messages, setMessages]   = useState([]);
  const [chantierNom, setChantierNom] = useState('');
  const [contenu, setContenu]     = useState('');
  const [loading, setLoading]     = useState(true);
  const [sending, setSending]     = useState(false);
  const [error, setError]         = useState('');

  const listRef    = useRef(null);
  const inputRef   = useRef(null);
  const latestIdRef = useRef(0);

  const scrollToBottom = () => {
    // Défile la liste seule, sans faire bouger la page
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  };

  const fetchMessages = useCallback(async (initial = false) => {
    try {
      const res  = await fetch(`/api/chantiers/${id}/chat?limit=100`);
      const json = await res.json();
      if (!res.ok || !json.success) return;

      const fetched = json.data.messages;
      if (initial) {
        setChantierNom(json.data.chantier_nom || '');
        setMessages(fetched);
        latestIdRef.current = fetched.at(-1)?.id_message || 0;
      } else {
        // N'ajouter que les nouveaux messages
        const nouveaux = fetched.filter(m => m.id_message > latestIdRef.current);
        if (nouveaux.length > 0) {
          setMessages(prev => [...prev, ...nouveaux]);
          latestIdRef.current = nouveaux.at(-1).id_message;
        }
      }
    } catch {
      // polling silencieux — ne pas afficher d'erreur
    } finally {
      if (initial) setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    if (status === 'authenticated') fetchMessages(true);
  }, [status, fetchMessages]);

  // Scroll au chargement initial et à chaque nouveau message
  useEffect(() => {
    scrollToBottom();
  }, [messages]);

  // Polling toutes les 5 secondes
  useEffect(() => {
    if (status !== 'authenticated') return;
    // Pas de requête quand l'onglet est en arrière-plan
    const interval = setInterval(() => { if (!document.hidden) fetchMessages(false); }, 5000);
    return () => clearInterval(interval);
  }, [status, fetchMessages]);

  const handleSend = async () => {
    const texte = contenu.trim();
    if (!texte || sending) return;

    setSending(true);
    setContenu('');
    try {
      const res  = await fetch(`/api/chantiers/${id}/chat`, {
        method:  'POST',
        headers: { 'Content-Type': 'application/json' },
        body:    JSON.stringify({ contenu: texte }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setError(json.error?.message || 'Erreur envoi');
        setContenu(texte); // restaurer le texte en cas d'erreur
        return;
      }
      const msg = json.data;
      setMessages(prev => [...prev, msg]);
      latestIdRef.current = msg.id_message;
    } catch {
      setError('Erreur réseau');
      setContenu(texte);
    } finally {
      setSending(false);
      inputRef.current?.focus();
    }
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  const myId = parseInt(session?.user?.id, 10);

  return (
    <>
      <EnTetePage titre="Discussion" description={`Messages internes${chantierNom ? ` du chantier ${chantierNom}` : ''}, visibles par l’équipe.`} />

      {error && (
        <div className="mb-4">
          <Alerte action={<button type="button" onClick={() => setError('')} className="text-[15px] font-semibold underline">Fermer</button>}>{error}</Alerte>
        </div>
      )}

      <div className="rounded-xl bg-app-surface border border-app-border flex flex-col overflow-hidden h-[min(70dvh,680px)] min-h-[420px] max-w-4xl">
        <div ref={listRef} className="flex-1 overflow-y-auto px-5 py-4" aria-live="polite">
          {loading ? (
            <Chargement texte="Chargement des messages…" />
          ) : messages.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center gap-2">
              <MessageCircle className="w-9 h-9 text-app-faint" aria-hidden="true" />
              <p className="text-[17px] font-semibold text-app-text">Aucun message pour l’instant</p>
              <p className="text-[15px] text-app-muted">Écrivez le premier message de l’équipe.</p>
            </div>
          ) : (
            messages.map((msg, i) => {
              const isMine = msg.id_utilisateur === myId;
              const showDate = i === 0 || !isSameDay(messages[i - 1].created_at, msg.created_at);
              const showAuteur = !isMine && (i === 0 || messages[i - 1].id_utilisateur !== msg.id_utilisateur || showDate);

              return (
                <div key={msg.id_message}>
                  {showDate && (
                    <div className="flex items-center gap-3 my-4">
                      <div className="flex-1 h-px bg-app-border" />
                      <span className="text-[13px] text-app-faint font-medium first-letter:uppercase">{fmtDateLabel(msg.created_at)}</span>
                      <div className="flex-1 h-px bg-app-border" />
                    </div>
                  )}
                  <div className={`flex flex-col ${isMine ? 'items-end' : 'items-start'} mb-2`}>
                    {showAuteur && (
                      <span className="text-[13px] text-app-muted font-semibold mb-1 ml-1">{msg.prenom} {msg.nom}</span>
                    )}
                    <div
                      className={`max-w-[85%] sm:max-w-md rounded-2xl px-4 py-2.5 text-[15px] leading-relaxed whitespace-pre-line break-words border ${
                        isMine
                          ? 'bg-app-accent-soft border-transparent text-app-text rounded-br-sm'
                          : 'bg-app-subtle border-app-border text-app-text rounded-bl-sm'
                      }`}
                    >
                      {msg.contenu}
                    </div>
                    <span className="mt-1 mx-1 font-data text-xs text-app-faint">{fmtHeure(msg.created_at)}</span>
                  </div>
                </div>
              );
            })
          )}
        </div>

        <form
          onSubmit={(e) => { e.preventDefault(); handleSend(); }}
          className="border-t border-app-border px-4 py-3 flex items-center gap-3 bg-app-subtle"
        >
          <label htmlFor="chat-message" className="sr-only">Votre message</label>
          <input
            id="chat-message"
            ref={inputRef}
            type="text"
            value={contenu}
            onChange={e => setContenu(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Écrire un message"
            disabled={sending}
            autoComplete="off"
            className="input-neu h-12 flex-1"
          />
          <button type="submit" disabled={!contenu.trim() || sending} aria-label="Envoyer le message" className="btn btn-primary h-12 w-12 p-0 shrink-0">
            <Send className="w-5 h-5" />
          </button>
        </form>
      </div>
    </>
  );
}
