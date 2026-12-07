// defaults.js: themes, page definitions and starter content for a new wedding.

export const THEMES = {
  garden: {
    name: "Garden",
    bg: "#f7f5ef", surface: "#ffffff", text: "#2f3a2f", muted: "#6b766b", accent: "#5c7a5a", accent2: "#c9b79c",
    heading: "'Cormorant Garamond', serif", body: "'Lora', serif", script: "'Great Vibes', cursive",
    ornament: "leaf",
  },
  classic: {
    name: "Classic",
    bg: "#fbfaf7", surface: "#ffffff", text: "#222222", muted: "#6d6d6d", accent: "#1f2a44", accent2: "#c8a96a",
    heading: "'Playfair Display', serif", body: "'Lora', serif", script: "'Great Vibes', cursive",
    ornament: "rule",
  },
  modern: {
    name: "Modern",
    bg: "#ffffff", surface: "#f4f4f4", text: "#111111", muted: "#666666", accent: "#111111", accent2: "#e0b0a0",
    heading: "'Josefin Sans', sans-serif", body: "'Inter', sans-serif", script: "'Josefin Sans', sans-serif",
    ornament: "none",
  },
  coastal: {
    name: "Coastal",
    bg: "#f2f7f9", surface: "#ffffff", text: "#1d3440", muted: "#5d7684", accent: "#2b7a99", accent2: "#e8d6b5",
    heading: "'DM Serif Display', serif", body: "'Montserrat', sans-serif", script: "'Great Vibes', cursive",
    ornament: "wave",
  },
  blush: {
    name: "Blush",
    bg: "#fdf6f4", surface: "#ffffff", text: "#4a2f33", muted: "#8f6f73", accent: "#c2737f", accent2: "#f0d3cc",
    heading: "'Cormorant Garamond', serif", body: "'Montserrat', sans-serif", script: "'Great Vibes', cursive",
    ornament: "dots",
  },
  midnight: {
    name: "Midnight",
    bg: "#141826", surface: "#1d2335", text: "#f1ede4", muted: "#a9a8b3", accent: "#d4b06a", accent2: "#3c4766",
    heading: "'Playfair Display', serif", body: "'Inter', sans-serif", script: "'Great Vibes', cursive",
    ornament: "stars",
  },
  rustic: {
    name: "Rustic",
    bg: "#f4ede3", surface: "#fffaf3", text: "#3b2c22", muted: "#7b6656", accent: "#9a5b3b", accent2: "#c9a27e",
    heading: "'DM Serif Display', serif", body: "'Lora', serif", script: "'Great Vibes', cursive",
    ornament: "leaf",
  },
  boho: {
    name: "Boho",
    bg: "#faf3ea", surface: "#fffdf9", text: "#4b3a2f", muted: "#8a7666", accent: "#c26a3d", accent2: "#d9b99b",
    heading: "'Josefin Sans', sans-serif", body: "'Lora', serif", script: "'Great Vibes', cursive",
    ornament: "dots",
  },
};

export const FONT_CHOICES = [
  "'Cormorant Garamond', serif",
  "'Playfair Display', serif",
  "'DM Serif Display', serif",
  "'Lora', serif",
  "'Josefin Sans', sans-serif",
  "'Montserrat', sans-serif",
  "'Inter', sans-serif",
  "'Great Vibes', cursive",
];

export const PAGE_DEFS = [
  { key: "home", label: "Welcome", required: true },
  { key: "story", label: "Our Story" },
  { key: "schedule", label: "Schedule" },
  { key: "travel", label: "Travel & Stay" },
  { key: "party", label: "Wedding Party" },
  { key: "registry", label: "Registry" },
  { key: "photos", label: "Photos" },
  { key: "faq", label: "Q & A" },
  { key: "rsvp", label: "RSVP" },
];

export const EVENT_TYPES = ["Ceremony", "Reception", "Rehearsal Dinner", "Welcome Party", "Brunch", "Mehndi", "Sangeet", "After Party", "Other"];

export function defaultSite({ wid, nameA, nameB, date, location, currency = "USD" }) {
  return {
    wid,
    published: false,
    coupleNames: { a: nameA, b: nameB },
    date: date || "",
    location: location || "",
    currency,
    theme: "garden",
    style: {},
    coverPhoto: null,
    passwordHash: null,
    pages: PAGE_DEFS.map((p) => ({ key: p.key, enabled: true, title: p.label })),
    content: {
      home: {
        headline: "We're getting married!",
        message: "We can't wait to celebrate with the people we love most. Here you'll find everything you need to know about our big day.",
        showCountdown: true,
      },
      story: {
        body: "Tell your guests how you met, the proposal, and everything in between.",
        timeline: [
          { id: "t1", when: "", title: "How we met", text: "" },
          { id: "t2", when: "", title: "The proposal", text: "" },
        ],
      },
      travel: {
        body: "Here's everything you need to get here and stay nearby.",
        hotels: [],
        airports: "",
      },
      party: { intro: "Meet the people standing beside us.", members: [] },
      registry: { intro: "Your presence is the greatest gift. If you'd like to give something more, here are a few ideas.", links: [] },
      photos: { intro: "A few of our favourite moments.", allowGuestUploads: true, requireApproval: true },
      faq: {
        items: [
          { id: "f1", q: "What should I wear?", a: "" },
          { id: "f2", q: "Can I bring a plus one?", a: "Your invitation will say if a plus one is included." },
          { id: "f3", q: "Are kids welcome?", a: "" },
        ],
      },
      rsvp: { intro: "Kindly reply by the date below. Find your invitation by typing your full name." },
    },
    events: [],
    rsvp: {
      deadline: "",
      askMeal: true,
      mealOptions: ["Chicken", "Fish", "Vegetarian"],
      askDietary: true,
      askSong: true,
      questions: [],
      allowOpenRsvp: true,
    },
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };
}

// Months before the wedding → tasks. Seeded into a new wedding's checklist.
export const CHECKLIST_TEMPLATE = [
  [12, "Set your budget", "Planning"],
  [12, "Draft the guest list", "Guests"],
  [12, "Choose a date and book the venue", "Venue"],
  [11, "Hire a wedding planner (optional)", "Vendors"],
  [10, "Book photographer & videographer", "Vendors"],
  [10, "Create your wedding website", "Planning"],
  [9, "Book caterer", "Vendors"],
  [9, "Choose your wedding party", "Planning"],
  [9, "Send save-the-dates", "Guests"],
  [8, "Shop for wedding attire", "Attire"],
  [8, "Book band or DJ", "Vendors"],
  [8, "Book florist", "Vendors"],
  [7, "Reserve hotel room blocks for guests", "Guests"],
  [7, "Set up your registry", "Planning"],
  [6, "Book officiant", "Vendors"],
  [6, "Plan the honeymoon", "Planning"],
  [5, "Order the cake", "Vendors"],
  [5, "Arrange transportation", "Vendors"],
  [4, "Order invitations", "Guests"],
  [4, "Buy wedding rings", "Attire"],
  [3, "Finalise the menu", "Vendors"],
  [3, "Plan the ceremony order", "Planning"],
  [2, "Send invitations", "Guests"],
  [2, "Get the marriage licence", "Planning"],
  [2, "Hair & makeup trial", "Attire"],
  [1, "Final dress fitting", "Attire"],
  [1, "Finalise the seating chart", "Guests"],
  [1, "Chase outstanding RSVPs", "Guests"],
  [1, "Confirm timeline with all vendors", "Vendors"],
  [0, "Pack for the honeymoon", "Planning"],
  [0, "Prepare vendor tips & final payments", "Vendors"],
  [0, "Send thank-you cards", "Guests"],
];

export const BUDGET_TEMPLATE = [
  ["Venue", 0.28],
  ["Catering", 0.22],
  ["Photography & Video", 0.1],
  ["Attire & Beauty", 0.08],
  ["Music & Entertainment", 0.07],
  ["Flowers & Decor", 0.08],
  ["Stationery", 0.03],
  ["Rings", 0.05],
  ["Transportation", 0.02],
  ["Favours & Gifts", 0.02],
  ["Other", 0.05],
];

export const VENDOR_CATEGORIES = [
  "Venue", "Planner", "Photographer", "Videographer", "Caterer", "Florist", "Music / DJ", "Officiant",
  "Cake", "Hair & Makeup", "Attire", "Rentals", "Transportation", "Stationery", "Other",
];

export const CARD_TEMPLATES = {
  elegant: { name: "Elegant", bg: "#fbf8f2", text: "#2c2c2c", accent: "#b08d57", heading: "'Playfair Display', serif", script: "'Great Vibes', cursive", border: "double" },
  botanical: { name: "Botanical", bg: "#f3f6ef", text: "#2f3a2f", accent: "#5c7a5a", heading: "'Cormorant Garamond', serif", script: "'Great Vibes', cursive", border: "leaf" },
  minimal: { name: "Minimal", bg: "#ffffff", text: "#111111", accent: "#111111", heading: "'Josefin Sans', sans-serif", script: "'Josefin Sans', sans-serif", border: "none" },
  night: { name: "Night", bg: "#151a2b", text: "#f2ecdf", accent: "#d4b06a", heading: "'Playfair Display', serif", script: "'Great Vibes', cursive", border: "frame" },
  blush: { name: "Blush", bg: "#fbefec", text: "#4a2f33", accent: "#c2737f", heading: "'Cormorant Garamond', serif", script: "'Great Vibes', cursive", border: "frame" },
};

export const ROLES = {
  owner: "Owner",
  editor: "Editor",
  viewer: "Viewer",
};
