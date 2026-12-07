// v1.21.19 (owner request): "What's new" — a card that pops up once on Home after an update.
// Plain words only: what changed for the person lifting, never file names, test names or audit codes.
// Every release that changes something you can see gets an entry here (test/whatsnew.check.mjs makes sure the
// current APP_VERSION has one). Newest first.
export const NOTES = [
  { v: '1.21.19', title: 'What’s new, right here', items: [
    'After an update, this card shows what changed — once. Settings → What’s new opens it again any time.',
  ] },
  { v: '1.21.18', title: 'Fairer flags, and new mesos start from the right day', items: [
    '<b>New meso, week 1:</b> an exercise you do on two days starts from that same day’s numbers in your last meso — chest day from chest day, not from a lighter upper day.',
    '<b>Heavier weight, fewer reps</b> isn’t marked as falling short anymore: grey arrow and “● Heavier” instead of an orange ▼.',
    '<b>First week of a new meso:</b> no negative flags. It starts lighter on purpose, so you’ll see “● New meso”, and a dip that week can’t cut next week’s sets.',
    '<b>Replace and Add an exercise:</b> both choices — Just today / Today and every later week — now fit on your screen.',
  ] },
  { v: '1.21.17', title: 'Skip an exercise', items: [
    '<b>Skip</b> sits next to Replace on every exercise. Use it when a machine is taken or something doesn’t feel right — it only affects today, and the workout can still finish.',
  ] },
];
// A phone that has never seen the card (it arrived in 1.21.19) shows everything after this version once.
export const SEEN_BEFORE_CARD = '1.21.16';
