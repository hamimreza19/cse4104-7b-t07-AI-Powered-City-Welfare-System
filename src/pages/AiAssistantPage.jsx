import { useState } from 'react';
import { Send } from 'lucide-react';
import { waterloggingAPI, outageAPI } from '../api/services';
import AiSuggestionBox from '../components/AiSuggestionBox';

export default function AiAssistantPage() {
  const [messages, setMessages] = useState([
    {
      sender: 'bot',
      text: 'Hello! How can I help today? I answer only from verified data and label anything unconfirmed.',
    },
  ]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);

  const askAssistant = async (promptText) => {
    const q = promptText || input;
    if (!q.trim()) return;
    setMessages((prev) => [...prev, { sender: 'user', text: q }]);
    setInput('');
    setLoading(true);

    try {
      if (q.toLowerCase().includes('outage') || q.toLowerCase().includes('electricity')) {
        const res = await outageAPI.list();
        const items = res.data || res.items || [];
        const summary =
          items.length > 0
            ? items
                .map((n) => `${n.area?.name_en || 'Area'}: ${n.reason} (${n.duration_minutes} mins)`)
                .join('; ')
            : 'No official outage notices scheduled currently.';
        setMessages((prev) => [
          ...prev,
          { sender: 'ai', text: `Official Outage Notices: ${summary}` },
        ]);
      } else {
        const res = await waterloggingAPI.list();
        const items = res.data || res.items || [];
        const verified = items
          .filter((i) => i.status === 'verified')
          .map((i) => i.area?.name_en || i.description);
        const pending = items
          .filter((i) => i.status === 'pending')
          .map((i) => i.area?.name_en || i.description);
        setMessages((prev) => [
          ...prev,
          {
            sender: 'ai',
            text: `Verified: ${verified.join(', ') || 'None'}.
Pending (not confirmed): ${pending.join(', ') || 'None'}.`,
          },
        ]);
      }
    } catch {
      setMessages((prev) => [
        ...prev,
        { sender: 'ai', text: 'Unable to fetch live civic records right now.' },
      ]);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 pb-24 sm:px-6">
      <div className="flex items-center gap-3">
        <h1 className="text-2xl font-bold text-gray-900">AI Assistant</h1>
        <span className="rounded-full bg-gray-100 px-3 py-0.5 text-xs text-gray-600">
          Civic Intelligence
        </span>
      </div>
      <p className="text-sm text-gray-500">Ask about waterlogging, outages or your reports.</p>

      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        <div className="flex flex-col rounded-2xl border border-gray-200 bg-white p-5 lg:col-span-2">
          <div className="flex-1 space-y-4 overflow-y-auto min-h-[300px]">
            {messages.map((m, idx) =>
              m.sender === 'user' ? (
                <div key={idx} className="ml-auto max-w-md rounded-2xl bg-emerald-800 px-4 py-3 text-sm text-white">
                  {m.text}
                </div>
              ) : m.sender === 'ai' ? (
                <AiSuggestionBox key={idx} title="AI answer" footerNote="Source: moderator-verified reports">
                  <pre className="whitespace-pre-wrap font-sans">{m.text}</pre>
                </AiSuggestionBox>
              ) : (
                <div key={idx} className="max-w-md rounded-2xl bg-emerald-50 px-4 py-3 text-sm text-gray-800">
                  {m.text}
                </div>
              )
            )}
            {loading && <p className="text-xs text-gray-400">Checking verified civic records...</p>}
          </div>

          <div className="mt-4 flex flex-wrap gap-2">
            {['Show waterlogged areas', 'Latest outage updates'].map((chip) => (
              <button
                key={chip}
                onClick={() => askAssistant(chip)}
                className="rounded-full bg-emerald-50 px-3.5 py-1.5 text-xs font-medium text-emerald-800 hover:bg-emerald-100"
              >
                {chip}
              </button>
            ))}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              askAssistant();
            }}
            className="mt-3 flex gap-2"
          >
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Type your message..."
              className="flex-1 rounded-full border border-gray-300 px-4 py-2.5 text-sm"
            />
            <button
              type="submit"
              className="flex h-10 w-10 items-center justify-center rounded-full bg-emerald-800 text-white"
            >
              <Send className="h-4 w-4" />
            </button>
          </form>
        </div>

        <div className="space-y-3 rounded-2xl border border-gray-200 bg-white p-5">
          <h2 className="font-bold text-gray-900">AI features in the system</h2>
          {[
            { title: 'News analysis', desc: 'NLP finds waterlogging news and Khulna locations' },
            { title: 'Report suggestion', desc: 'Gemini suggests category, summary, severity' },
            { title: 'Matching help', desc: 'Finds similar lost and found listings' },
            { title: 'Outage insights', desc: 'Spots recurring outage patterns' },
          ].map((f) => (
            <div key={f.title} className="rounded-xl border border-gray-100 p-3.5">
              <h3 className="text-sm font-bold text-gray-900">{f.title}</h3>
              <p className="mt-0.5 text-xs text-gray-500">{f.desc}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
