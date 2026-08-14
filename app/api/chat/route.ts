import { NextResponse } from "next/server";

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

function clamp(min: number, max: number, value: number) {
  return Math.max(min, Math.min(max, value));
}

function hashMessage(message: string) {
  let hash = 0;
  for (let index = 0; index < message.length; index += 1) {
    hash = (hash * 31 + message.charCodeAt(index)) % 100000;
  }
  return hash;
}

function buildTrendShift(message: string) {
  const normalized = message.toLowerCase();
  if (normalized.includes("drop") || normalized.includes("decline")) return -18;
  if (normalized.includes("stable") || normalized.includes("flat")) return 0;
  if (normalized.includes("growth") || normalized.includes("increase")) return 14;
  return (hashMessage(message) % 11) - 5;
}

function buildRevenueBars(message: string): RevenuePoint[] {
  const normalized = message.toLowerCase();
  const shift = buildTrendShift(message);

  if (normalized.includes("decline") || normalized.includes("drop")) {
    return [
      { label: "Jan", value: 92 },
      { label: "Feb", value: 84 },
      { label: "Mar", value: 72 },
      { label: "Apr", value: 63 },
      { label: "May", value: 49 },
      { label: "Jun", value: 38 }
    ];
  }

  if (normalized.includes("flat") || normalized.includes("stable")) {
    return [
      { label: "Jan", value: 60 },
      { label: "Feb", value: 62 },
      { label: "Mar", value: 61 },
      { label: "Apr", value: 63 },
      { label: "May", value: 62 },
      { label: "Jun", value: 64 }
    ];
  }

  const baseline = [42, 58, 71, 64, 88, 95];
  const adjusted = baseline.map((value, index) => clamp(10, 100, value + shift + index * (shift > 0 ? 1 : 0)));

  return [
    { label: "Jan", value: adjusted[0] },
    { label: "Feb", value: adjusted[1] },
    { label: "Mar", value: adjusted[2] },
    { label: "Apr", value: adjusted[3] },
    { label: "May", value: adjusted[4] },
    { label: "Jun", value: adjusted[5] }
  ];
}

function buildCategoryShare(message: string): SharePoint[] {
  const normalized = message.toLowerCase();

  if (normalized.includes("electronics")) {
    return [
      { label: "Electronics", value: 58, tone: "#7dd3fc" },
      { label: "Furniture", value: 19, tone: "#fda4af" },
      { label: "Office", value: 15, tone: "#86efac" },
      { label: "Accessories", value: 8, tone: "#fcd34d" }
    ];
  }

  if (normalized.includes("furniture")) {
    return [
      { label: "Furniture", value: 52, tone: "#fda4af" },
      { label: "Electronics", value: 23, tone: "#7dd3fc" },
      { label: "Office", value: 17, tone: "#86efac" },
      { label: "Accessories", value: 8, tone: "#fcd34d" }
    ];
  }

  return defaultCharts.categoryShare;
}

function buildFunnel(message: string): FunnelPoint[] {
  const normalized = message.toLowerCase();

  if (normalized.includes("drop") || normalized.includes("loss")) {
    return [
      { label: "Leads", value: 10000 },
      { label: "Qualified", value: 6200 },
      { label: "Proposals", value: 2500 },
      { label: "Closed", value: 620 }
    ];
  }

  if (normalized.includes("growth") || normalized.includes("increase")) {
    return [
      { label: "Leads", value: 15000 },
      { label: "Qualified", value: 9200 },
      { label: "Proposals", value: 4300 },
      { label: "Closed", value: 1400 }
    ];
  }

  return defaultCharts.funnel;
}

function inferResponse(message: string): ChartState {
  const normalized = message.toLowerCase();
  const selectedRevenue = buildRevenueBars(normalized);
  const selectedCategory = buildCategoryShare(normalized);
  const selectedFunnel = buildFunnel(normalized);

  const intentParts = [];

  if (normalized.includes("revenue") || normalized.includes("trend")) {
    intentParts.push("revenue trend");
  }
  if (normalized.includes("category") || normalized.includes("electronics") || normalized.includes("furniture")) {
    intentParts.push("category mix");
  }
  if (normalized.includes("funnel") || normalized.includes("pipeline")) {
    intentParts.push("pipeline flow");
  }

  const title = intentParts.length > 0 ? `Updated view for ${intentParts.join(", ")}` : defaultCharts.title;
  const hash = hashMessage(message);
  const topCategory = selectedCategory[0]?.label ?? "Category";

  const insight =
    intentParts.length > 0
      ? `I converted your request into ${intentParts.join(", ")} and updated all charts on the page.`
      : `I interpreted your question and refreshed the charts with the closest matching sales pattern.`;

  return {
    title,
    subtitle: `Question: "${message}"`,
    insight: `${insight} The highlighted focus is ${topCategory}. View key: ${hash}.`,
    revenueBars: selectedRevenue,
    categoryShare: selectedCategory,
    funnel: selectedFunnel
  };
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as { message?: string };
    const message = body.message?.trim();

    if (!message) {
      return NextResponse.json({ error: "Message is required." }, { status: 400 });
    }

    const charts = inferResponse(message);

    return NextResponse.json({
      answer: `I converted your question into updated sales charts for: ${charts.title.toLowerCase()}.`,
      charts
    });
  } catch {
    return NextResponse.json({ error: "Unable to parse the message." }, { status: 500 });
  }
}
