"use client";

import { useEffect, useMemo, useState } from "react";
import {
  addDoc,
  collection,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  type DocumentData
} from "firebase/firestore";
import { db } from "../lib/firebase";

type ChatMessage = {
  id: string;
  kind: "bot" | "user";
  text: string;
  pending?: boolean;
};

type RevenuePoint = { label: string; value: number };
type SharePoint = { label: string; value: number; tone: string };
type FunnelPoint = { label: string; value: number };

type ChartState = {
  title: string;
  subtitle: string;
  insight: string;
  revenueBars: RevenuePoint[];
  categoryShare: SharePoint[];
  funnel: FunnelPoint[];
};

const defaultCharts: ChartState = {
  title: "Dashboard Overview",
  subtitle: "Baseline sales patterns from the dataset",
  insight: "Ask a question in the chat to reshape the charts below.",
  revenueBars: [
    { label: "Jan", value: 42 },
    { label: "Feb", value: 58 },
    { label: "Mar", value: 71 },
    { label: "Apr", value: 64 },
    { label: "May", value: 88 },
    { label: "Jun", value: 95 }
  ],
  categoryShare: [
    { label: "Electronics", value: 46, tone: "#7dd3fc" },
    { label: "Furniture", value: 27, tone: "#fda4af" },
    { label: "Office", value: 19, tone: "#86efac" },
    { label: "Accessories", value: 8, tone: "#fcd34d" }
  ],
  funnel: [
    { label: "Leads", value: 12840 },
    { label: "Qualified", value: 7240 },
    { label: "Proposals", value: 3180 },
    { label: "Closed", value: 940 }
  ]
};

function Sparkline({ values }: { values: number[] }) {
  const max = Math.max(...values);
  const points = values
    .map((value, index) => {
      const x = (index / (values.length - 1)) * 100;
      const y = 100 - (value / max) * 100;
      return `${x},${y}`;
    })
    .join(" ");

  return (
    <svg viewBox="0 0 100 100" className="sparkline" aria-hidden="true">
      <polyline points={points} />
    </svg>
  );
}

function normalizeMessage(doc: DocumentData, id: string): ChatMessage {
  return {
    id,
    kind: doc.kind === "user" ? "user" : "bot",
    text: typeof doc.text === "string" ? doc.text : ""
  };
}

function clampPercentage(value: number) {
  return Math.max(0, Math.min(100, value));
}

export default function Home() {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [isSending, setIsSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [chartState, setChartState] = useState<ChartState>(defaultCharts);

  useEffect(() => {
    const chatRef = collection(db, "chatMessages");
    const chatQuery = query(chatRef, orderBy("createdAt", "asc"));

    return onSnapshot(
      chatQuery,
      (snapshot) => {
        setMessages(snapshot.docs.map((doc) => normalizeMessage(doc.data(), doc.id)));
        setError(null);
      },
      (snapshotError) => {
        setError(snapshotError.message);
      }
    );
  }, []);

  const hasMessages = messages.length > 0;

  const placeholderMessages = useMemo(
    () => [
      { kind: "bot" as const, text: "Ask me anything about sales performance." },
      { kind: "user" as const, text: "Show me the latest revenue trend." },
      { kind: "bot" as const, text: "Revenue is trending upward across the last six months." }
    ],
    []
  );

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const text = input.trim();
    if (!text || isSending) return;

    setIsSending(true);
    setError(null);
    setInput("");

    try {
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: text })
      });

      const payload = (await response.json()) as {
        answer?: string;
        charts?: ChartState;
        error?: string;
      };

      if (!response.ok) {
        throw new Error(payload.error ?? "Failed to generate chart response.");
      }

      if (payload.charts) {
        setChartState(payload.charts);
      }

      await Promise.all([
        addDoc(collection(db, "chatMessages"), {
          kind: "user",
          text,
          createdAt: serverTimestamp()
        }),
        payload.answer
          ? addDoc(collection(db, "chatMessages"), {
              kind: "bot",
              text: payload.answer,
              createdAt: serverTimestamp()
            })
          : Promise.resolve()
      ]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to send message.");
      setInput(text);
    } finally {
      setIsSending(false);
    }
  }

  return (
    <main className="dashboardPage">
      <section className="heroPanel">
        <div className="heroCopy">
          <p className="eyebrow">Sales Intelligence</p>
          <h1>{chartState.title}</h1>
          <p className="heroText">{chartState.subtitle}</p>
          <p className="heroText heroInsight">{chartState.insight}</p>
        </div>

        <div className="heroTrendCard" aria-label="Revenue trend">
          <div className="cardHeader">
            <div>
              <span className="cardLabel">Monthly revenue</span>
              <h2>Revenue trend</h2>
            </div>
            <span className="badge">Live from chat</span>
          </div>
          <div className="barChart" role="img" aria-label="Monthly revenue bar chart">
            {chartState.revenueBars.map((bar) => (
              <div className="barGroup" key={bar.label}>
                <div className="barValue">{bar.value}</div>
                <div className="barTrack">
                  <div className="barFill" style={{ height: `${clampPercentage(bar.value)}%` }} />
                </div>
                <div className="barLabel">{bar.label}</div>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="gridLayout">
        <article className="panel chartPanel">
          <div className="cardHeader">
            <div>
              <span className="cardLabel">Category split</span>
              <h2>Sales by category</h2>
            </div>
            <span className="mutedChip">Parsed</span>
          </div>
          <div className="donutWrap" aria-label="Category share chart">
            <div className="donut" aria-hidden="true">
              <div className="donutHole">
                <strong>{chartState.categoryShare[0]?.value ?? 0}%</strong>
                <span>{chartState.categoryShare[0]?.label ?? "Category"}</span>
              </div>
            </div>
            <ul className="legend">
              {chartState.categoryShare.map((item) => (
                <li key={item.label}>
                  <span className="legendSwatch" style={{ background: item.tone }} />
                  <span>{item.label}</span>
                  <strong>{item.value}%</strong>
                </li>
              ))}
            </ul>
          </div>
        </article>

        <article className="panel chartPanel">
          <div className="cardHeader">
            <div>
              <span className="cardLabel">Pipeline velocity</span>
              <h2>Funnel overview</h2>
            </div>
            <span className="mutedChip">Query-aware</span>
          </div>
          <div className="funnelList" aria-label="Sales funnel">
            {chartState.funnel.map((stage, index) => {
              const maxValue = chartState.funnel[0]?.value ?? 1;
              const width = maxValue > 0 ? (stage.value / maxValue) * 100 : 0;

              return (
                <div className="funnelRow" key={stage.label}>
                  <div className="funnelLabel">
                    <span>{stage.label}</span>
                    <strong>{stage.value.toLocaleString()}</strong>
                  </div>
                  <div className="funnelTrack">
                    <div
                      className="funnelFill"
                      style={{ width: `${clampPercentage(width - index * 2)}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </article>

        <article className="panel sparkPanel">
          <div className="cardHeader">
            <div>
              <span className="cardLabel">Signal</span>
              <h2>Customer momentum</h2>
            </div>
            <span className="badge soft">Query-driven</span>
          </div>
          <div className="sparkMeta">
            <span>Weekly growth</span>
            <strong>+12.9%</strong>
          </div>
          <Sparkline values={[18, 24, 19, 31, 27, 35, 44, 41, 53, 49, 58]} />
        </article>
      </section>

      <aside className="chatBox" aria-label="Chat support">
        <div className="chatHeader">
          <div>
            <span>Online</span>
            <h2>Chat Support</h2>
          </div>
          <div className="statusDot" aria-hidden="true" />
        </div>
        <div className="chatMessages" aria-label="Chat messages">
          {hasMessages
            ? messages.map((message) => (
                <p key={message.id} className={`message ${message.kind}`}>
                  {message.text}
                </p>
              ))
            : placeholderMessages.map((message, index) => (
                <p key={index} className={`message ${message.kind}`}>
                  {message.text}
                </p>
              ))}
        </div>
        <form className="chatInput" onSubmit={handleSubmit} aria-label="Send a message">
          <input
            type="text"
            placeholder={error ? error : "Type your message"}
            aria-label="Message"
            value={input}
            onChange={(event) => setInput(event.target.value)}
            disabled={isSending}
          />
          <button type="submit" disabled={isSending}>
            {isSending ? "Sending" : "Send"}
          </button>
        </form>
      </aside>
    </main>
  );
}
