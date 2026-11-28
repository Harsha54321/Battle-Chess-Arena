// Classic piece avatars: shown as a glyph in 2D and as the original faceless player in the 3D arena.
export const classicAvatars = ["♔", "♕", "♖", "♗", "♘", "♙"];

// Kept for older imports.
export const avatars = classicAvatars;

export const avatarGroups = [
  { id: "men", label: "Men" },
  { id: "women", label: "Women" },
  { id: "boys", label: "Boys" },
  { id: "girls", label: "Girls" },
  { id: "classic", label: "Classic pieces" },
];

/*
 * People avatars. The id is what is stored on the player (max 10 characters).
 * The same description drives the flat portrait in menus and the real face,
 * hair and clothes of the player at the 3D table.
 *
 * hairStyle: short | side | quiff | curly | long | bob | bun | pony | pigtails
 * outfit:    tee | shirt | blazer | suit | hoodie | sweater | blouse
 */
export const portraitAvatars = [
  { id: "men1", group: "men", label: "Arjun", gender: "male", age: "adult", skin: "#c68c61", hair: "#1b130e", hairStyle: "short", eyes: "#3b2412", beard: "stubble", glasses: false, outfit: "blazer", shirt: "#27415f", collar: "#e9e4d8", tie: "#a23b3b", trousers: "#1c2128" },
  { id: "men2", group: "men", label: "Daniel", gender: "male", age: "adult", skin: "#efc7a1", hair: "#6a4326", hairStyle: "side", eyes: "#4a6a86", beard: "none", glasses: true, outfit: "shirt", shirt: "#d9dde3", collar: "#f4f1ea", tie: "#2c4a73", trousers: "#2a2f38" },
  { id: "men3", group: "men", label: "Marcus", gender: "male", age: "adult", skin: "#7a4a2d", hair: "#0d0a08", hairStyle: "short", eyes: "#2a170b", beard: "full", glasses: false, outfit: "hoodie", shirt: "#4b5563", collar: "#4b5563", tie: "", trousers: "#1b2230" },
  { id: "women1", group: "women", label: "Priya", gender: "female", age: "adult", skin: "#e2ad88", hair: "#25150e", hairStyle: "long", eyes: "#3a2210", beard: "none", glasses: false, outfit: "blouse", shirt: "#a8324a", collar: "#a8324a", tie: "", trousers: "#222733", lips: "#b5495b" },
  { id: "women2", group: "women", label: "Sofia", gender: "female", age: "adult", skin: "#b57a53", hair: "#120c09", hairStyle: "bun", eyes: "#2a170b", beard: "none", glasses: false, outfit: "blazer", shirt: "#1f6f78", collar: "#f1ece2", tie: "", trousers: "#1e242c", lips: "#9c3d4a" },
  { id: "women3", group: "women", label: "Hannah", gender: "female", age: "adult", skin: "#f1d0b3", hair: "#a85a22", hairStyle: "bob", eyes: "#4f7a5a", beard: "none", glasses: true, outfit: "sweater", shirt: "#d8ccb4", collar: "#d8ccb4", tie: "", trousers: "#2b2f39", lips: "#c0606a" },
  { id: "boys1", group: "boys", label: "Rohan", gender: "male", age: "young", skin: "#d4a077", hair: "#2a1b10", hairStyle: "short", eyes: "#3b2412", beard: "none", glasses: false, outfit: "tee", shirt: "#2d6cdf", collar: "#2d6cdf", tie: "", trousers: "#2a3140" },
  { id: "boys2", group: "boys", label: "Leo", gender: "male", age: "young", skin: "#f0c8a4", hair: "#8a5a2b", hairStyle: "quiff", eyes: "#4a6a86", beard: "none", glasses: false, outfit: "hoodie", shirt: "#2f9e6b", collar: "#2f9e6b", tie: "", trousers: "#232a36" },
  { id: "boys3", group: "boys", label: "Kabir", gender: "male", age: "young", skin: "#8a5a3a", hair: "#100c0a", hairStyle: "curly", eyes: "#26150a", beard: "none", glasses: true, outfit: "tee", shirt: "#e8872b", collar: "#e8872b", tie: "", trousers: "#252c3a" },
  { id: "girls1", group: "girls", label: "Anaya", gender: "female", age: "young", skin: "#e0ae88", hair: "#2a1a12", hairStyle: "pigtails", eyes: "#3a2210", beard: "none", glasses: false, outfit: "tee", shirt: "#e0568f", collar: "#e0568f", tie: "", trousers: "#2a3140", lips: "#c4616d" },
  { id: "girls2", group: "girls", label: "Mia", gender: "female", age: "young", skin: "#f2d0b0", hair: "#c9902f", hairStyle: "pony", eyes: "#4a7aa6", beard: "none", glasses: false, outfit: "hoodie", shirt: "#7a4fd1", collar: "#7a4fd1", tie: "", trousers: "#232a36", lips: "#cc7a80" },
  { id: "girls3", group: "girls", label: "Zara", gender: "female", age: "young", skin: "#9a6542", hair: "#0f0a08", hairStyle: "long", eyes: "#26150a", beard: "none", glasses: false, outfit: "tee", shirt: "#f0b92f", collar: "#f0b92f", tie: "", trousers: "#252c3a", lips: "#a8484f", fringe: true },
];

// The computer opponent: a calm, grey-haired player in a charcoal suit. Not selectable.
export const AI_PORTRAIT = { id: "ai", group: "ai", label: "Arena AI", gender: "male", age: "adult", skin: "#dcae88", hair: "#8d9096", hairStyle: "side", eyes: "#3e5668", beard: "none", glasses: true, outfit: "suit", shirt: "#2b3038", collar: "#eceae4", tie: "#b8892e", trousers: "#1a1d23" };

const byId = new Map([...portraitAvatars, AI_PORTRAIT].map((entry) => [entry.id, entry]));

/** Portrait description for an avatar id, or null for the classic glyph avatars. */
export function getPortrait(id) {
  return (typeof id === "string" && byId.get(id)) || null;
}

export function portraitsInGroup(groupId) {
  return portraitAvatars.filter((entry) => entry.group === groupId);
}
