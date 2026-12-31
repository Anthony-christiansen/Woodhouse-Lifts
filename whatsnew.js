// v1.21.19 (owner request): "What's new" — a card that pops up once on Home after an update.
// Plain words only: what changed for the person lifting, never file names, test names or audit codes.
// Every release that changes something you can see gets an entry here (test/whatsnew.check.mjs makes sure the
// current APP_VERSION has one). Newest first.
export const NOTES = [
  { v: '1.35.1', title: 'Smarter progression', items: [
    '<b>Doing the plan is on plan:</b> hitting today’s suggestion no longer counts as being stuck, so it doesn’t add sets. Sets go up when you’re genuinely stuck for two separate weeks.',
    '<b>A drop isn’t being stuck:</b> when performance falls, sets are held, and repeated drops ease the weight. The note on the lift says why.',
    '<b>Your latest feedback counts:</b> a recent joint-pain report or “Too much” holds the lift on any day this block, and unanswered questions never earn an extra rep.',
    '<b>“Pretty good” is never easier than “Pushed my limit”</b> for the same set.',
  ] },
  { v: '1.35.0', title: 'Your workout at a glance', items: [
    '<b>A compact header</b> at the top of each workout shows the week (for example “Week 3 of 5”) and the kind of week or program.',
    '<b>One progress bar:</b> “8 of 20 lifting sets”, updated as you log. It counts lifting only: cardio and conditioning aren’t part of it, and skipped exercises don’t count.',
    '<b>Saved or not, at a glance:</b> “Saved” once your sets reach the server, or “2 to sync” while they wait on your phone with no signal.',
  ] },
  { v: '1.34.0', title: 'Drills, footwork and jumps', items: [
    '<b>More to choose from:</b> toe taps, high knees, lateral shuffles, fast feet, agility ladder, line hops, skater jumps, tuck jumps, single-leg hops and more, in four groups: running sprints, machine & HIIT, footwork & agility, and jumps & landings. Tap “What is …?” for a one-line explanation.',
    '<b>Log what you tracked:</b> seconds for timed drills, jumps or reps for sets, or both. Each drill shows only the boxes it needs. Snap-downs are reps, pogo jumps can be jumps or seconds, and single-leg hops are one leg per set.',
    '<b>Several drills in one workout.</b> Save adds a new one, and Edit changes exactly the one you pick. Saved drills show in History and on the week’s Cardio page.',
    '<b>Not in the list?</b> Pick “Other / not listed”, give it a name, and log reps, seconds or both. Logged the wrong thing? Delete it, with Undo.',
    '<b>Jumps & landings ask two optional questions:</b> any pain (none, mild, significant) and how the landings felt (controlled, a little unstable, poor). They’re kept in History.',
    '<b>Nothing is added for you:</b> jump numbers never go up by themselves, and the next set never copies a finished result.',
  ] },
  { v: '1.33.0', title: 'Remove an exercise from your plan', items: [
    '<b>Every exercise has a Remove button</b> (×), next to Replace and Skip.',
    '<b>Remove it from today, or from today and every later week of that day.</b> Before anything changes, you see exactly which weeks change and which are kept (for example a workout you’ve already started).',
    '<b>Your history is never deleted.</b> Logged sets, ratings and workouts you’ve started or finished stay. If you’ve logged sets of it today, it stays today and you can still remove it from later weeks.',
    '<b>Changed your mind?</b> Tap Undo to put it back exactly as it was.',
  ] },
  { v: '1.32.1', title: 'One tap logs a set', items: [
    '<b>One ✓ logs the set.</b> If you leave the reps box as it is, the ✓ logs the reps it shows (the button says exactly what it will log, for example “70 lb × 10 reps at 2 RIR”). No more second tap.',
    '<b>Did a different number?</b> Type it before the ✓ (or change it after). What you type is what’s logged, at the planned effort, and next week builds on it.',
    '<b>A quick double tap logs one set</b> instead of logging and undoing it. A later tap on a logged set still undoes it, as before.',
  ] },
  { v: '1.32.0', title: '“Pushed my limit” still moves you forward', items: [
    '<b>Rating a lift “Pushed my limit” no longer stops your progress.</b> When this week asks you to stop closer to failure, you still get the extra rep, at the same weight (reps before weight).',
    '<b>Same effort as last week? Try one more rep.</b> After “Pretty good” or “Pushed my limit”, the app suggests one more rep at the same weight, set by set. At the top of your rep range it adds the smallest weight step instead, within the usual limits.',
    '<b>It still holds when it should:</b> after “Too much”, joint pain, still being sore, a drop in performance, or reps that didn’t go up last time, it suggests matching last time. Your effort targets, sets and logged workouts don’t change. Log what you actually do.',
  ] },
  { v: '1.31.1', title: 'Clearer error messages', items: [
    '<b>When something can’t be saved, the app now says why in plain words</b> (for example “the server didn’t accept one of the numbers — check them and try again”) instead of showing a database message.',
    '<b>Nothing is hidden:</b> a refused change is still kept in Settings → Sync problems, now with a “Technical detail” line you can share if you need help.',
  ] },
  { v: '1.31.0', title: 'A steadier effort plan', items: [
    '<b>Exactly one all-out week per block:</b> effort now counts down evenly and reaches 0 reps short only in the last hard week before the light week (a 4-week block is 3, 2, 0, then light). Hybrid, strength and athletic plans keep their higher limits.',
    '<b>How you recover no longer changes the planned effort.</b> If you were still beat up, had joint pain, rated it “Too much”, or performance dropped with poor recovery, the app keeps last time’s weight and reps (and trims sets as before) instead of moving the effort target.',
    '<b>Nothing about logging changes:</b> you still just enter the reps you did. Plans you already have keep their saved targets, and every screen (home, the meso overview and the workout) shows those same numbers. Hybrid weeks show their range (legs 3, upper body 2), and an exercise you add takes the same target as that day’s other lifts of its kind.',
  ] },
  { v: '1.30.1', title: 'Clearer weekly targets', items: [
    '<b>When this week asks for more reps at the same weight, it now says why:</b> for example “Same weight, 8 reps — today is 1 rep short instead of 3”. Stopping closer to failure at the same weight means a couple more reps.',
    '<b>Workouts logged before 19 December now count fully.</b> They were done at that week’s planned reps-in-reserve, so the weight can go up from them like any other workout. Your logged sets are not changed.',
    '<b>You never set reps-in-reserve yourself:</b> the app shows the target, you log the reps you actually did. If a target was too many, log what you got and next week adjusts.',
  ] },
  { v: '1.30.0', title: 'Suggested weights in 2.5 lb steps', items: [
    '<b>When the suggested weight in pounds changes, it moves in 2.5 lb steps</b> (e.g. 122.5, not 123.5), so it matches the plates you have. When the app says stay, you keep exactly the weight you used.',
    '<b>Your progress works exactly as before:</b> the app still decides whether to go up, stay or go down the same way; only a new number is rounded, never past the usual weekly limit, and a “stay” is never made heavier or lighter.',
    '<b>What you logged is never changed,</b> and you can still type any weight you actually lifted. The 1 lb smallest-jump choice is gone (a saved 1 lb now counts as 2.5 lb). Kilograms work as before.',
  ] },
  { v: '1.29.0', title: 'Start your first plan in one tap', items: [
    '<b>After the setup questions you see your plan in plain words:</b> each day, its exercises and how many sets, fitted to the time you have.',
    '<b>Start this plan</b> and you’re ready for your first workout. Want to change something first? <b>Customize</b> opens the full editor, but you never have to use it.',
  ] },
  { v: '1.28.0', title: 'A simpler way to set up your first plan', items: [
    '<b>New accounts get five quick questions:</b> your goal, how much lifting you’ve done, your equipment, your week and any sore spots. The plan builder then opens with your answers filled in.',
    '<b>Your experience and workout length now follow your account</b>, so a second phone starts with them too. Anything already set on a phone stays as it is.',
  ] },
  { v: '1.27.0', title: 'Choose how much the app explains', items: [
    '<b>New in Settings: Guided, Balanced or Detailed.</b> It only changes how much is explained on screen; your plan, weights, sets and reps-in-reserve stay exactly the same in every view. The Guided and Detailed screens arrive in the next updates, so for now all three look the same.',
    '<b>Nothing changes until you choose:</b> everyone starts on Balanced, which is the screen you know. Your choice is saved to your account, so it follows you to another phone.',
  ] },
  { v: '1.26.0', title: 'Cardio logs what your machine shows', items: [
    '<b>Treadmill:</b> log minutes, speed (mph) and incline.',
    '<b>Assault bike:</b> log minutes and average RPM, with watts, calories and resistance level if you want them. Other machines ask for their own numbers (level, RPM, distance …).',
    '<b>RPE is optional now.</b> It’s still there under each bout (and under easy aerobic in Hybrid), and every RPE you logged before is kept. Minutes alone log a bout.',
    '<b>Your weekly minutes count the same as before.</b> “Last time” shows your numbers from the last session on that machine.',
  ] },
  { v: '1.25.1', title: 'Clearer for screen readers', items: [
    '<b>Mesocycles list:</b> each program is now read out exactly as it appears on screen — name, dates, plan and status — so voice control and screen readers match what you see.',
  ] },
  { v: '1.25.0', title: 'Download your data', items: [
    '<b>New in Settings → Your data:</b> “Download my data” saves one file with everything in your account — programs, workouts, every set, cardio, ratings and settings.',
    '<b>Only yours, and nothing changes:</b> the file holds just your own account, and downloading it doesn’t change anything in the app.',
  ] },
  { v: '1.23.4', title: 'Only the real Woodhouse Lifts', items: [
    '<b>The app only starts at its official address.</b> A copy opened anywhere else won’t start, so your sign-in and your sets can only ever go to your real account.',
  ] },
  { v: '1.23.3', title: 'Cardio saves you can trust', items: [
    '<b>No double entries:</b> Save cardio shows “Saving…” and can’t be tapped twice.',
    '<b>Works with no signal:</b> the session is kept on your phone, shown as “waiting to sync” and counted in this week’s minutes, then sent once when you’re back online.',
  ] },
  { v: '1.23.2', title: 'One program at a time', items: [
    '<b>Switching programs is always on purpose.</b> Opening a day in a paused program, or in a new one while another is running, shows “Switch to …” first — your current program is paused exactly as it is, never left running alongside.',
    '<b>Mark complete asks first</b>, because a finished program can’t be made current again.',
  ] },
  { v: '1.23.1', title: 'Smarter weight steps, and logs that match what you did', items: [
    '<b>Weight steps scale with the lift:</b> about 2.5% (up to 5% on an easy week) instead of a flat 5 lb — e.g. leg press 300 → 307.5. When the next dumbbell is more than 5% heavier, you add reps and step up by hand.',
    '<b>One rough session no longer drops the weight.</b> Fall short of the rep range once and you keep the weight; it only comes down if it happens twice in a row.',
    '<b>Logging confirms the reps-left you aimed for:</b> “Log 90 lb × 12 at 0 RIR”. Tapping ✓ on an empty reps box now fills the suggestion first and asks for a second tap, so nothing is logged that you didn’t do. Reps left is always the planned effort — if you did more or fewer reps, change the reps. The set-1 “reps left” picker is gone.',
    '<b>Suggestions stay inside your rep range.</b> If last time was well above it, the weight still rises at most 5% and the note says what heavier weight would match, so a bigger jump is your call. If you were under it, joint pain, “Too much” or still being beat up keep your reps where they were instead of pushing you to the minimum. A set you log can have any number of reps.',
    '<b>Weight changes need real evidence:</b> a lighter weight only after two comparable short sessions (same lift, same weight, same day), never just because this week asks for more reps in reserve. Sets logged before this update, which have no reps-left on record, keep the same weight until your next logged session.',
    '<b>Safety first:</b> joint pain on an exercise always holds it, and sets are only added when you answered “no joint pain” — any pain, or no answer, keeps them.',
    '<b>Sprints:</b> a rep counts only with its key numbers (e.g. distance and time), labels stay visible, watts and calories are never mixed, and sprints logged anywhere count for your Hybrid next-day check.',
  ] },
  { v: '1.23.0', title: 'Sprints & HIIT, measured by speed', items: [
    '<b>Pick your sprint type</b> — treadmill, open sprints on turf or a track, hill, flying, shuttles, sled, stairs, assault bike, spin bike, rower, SkiErg, jump rope or burpee intervals. Find it on the Cardio page, and on Hybrid Athlete leg days the Accelerations item uses it.',
    '<b>Each rep is logged with numbers, not feelings:</b> mph and seconds on a treadmill, yards and time on the ground (the app works out your speed), watts and RPM on a bike, split on a rower. No RPE.',
    '<b>Knows when to stop:</b> once a rep is 10% slower than your best that day, it tells you the set is done — more reps would train fatigue, not speed. “Last time” compares only the same type at the same distance.',
  ] },
  { v: '1.22.8', title: 'Sprints and jumps after lifting too', items: [
    '<b>Only the warm-up is at the top</b> of Hybrid Athlete workouts now. Accelerations and jumps moved to the bottom card with your cardio — sprints and jumps first (freshest legs left), then easy cardio or walk-jog.',
  ] },
  { v: '1.22.7', title: 'Cardio after lifting, distance in miles', items: [
    '<b>Cardio is at the bottom of your workout</b> so your lifts aren’t done tired. On Hybrid Athlete workouts the warm-up and any sprints or jumps stay at the top (they need you fresh); easy cardio and walk-jog move below your last lift.',
    '<b>Distance in miles, to the tenth</b> — 0.1, 1.6 and so on. Sprint distances are in yards.',
  ] },
  { v: '1.22.6', title: '“Slept poorly” no longer logs anything', items: [
    '<b>Fixed:</b> ticking “Slept poorly” on a Hybrid Athlete workout marked the first conditioning item as logged, and if you’d already logged it, cleared what you entered. Now it only turns off sprints and jumps for the day. “Log” also needs something entered.',
  ] },
  { v: '1.22.5', title: 'Dates on your mesocycles', items: [
    '<b>Tell same-name mesos apart:</b> every meso now shows when you started it and last trained it (or when it was created, if it hasn’t started) — on the Mesocycles list, the meso page, All-time totals and when building a new meso.',
  ] },
  { v: '1.22.4', title: 'Light-week weights on light bars', items: [
    '<b>Fixed:</b> on an EZ bar or other light bar under 45 lb, a light week could suggest 45 lb (more than your working weight) because the app assumed an Olympic bar. Now it goes down from what you lifted — e.g. 20 lb → 15 lb.',
  ] },
  { v: '1.22.3', title: 'Right starting weights after a Hybrid copy', items: [
    '<b>Week 1 of a Hybrid Athlete copy</b> now starts each lift from the same day of your previous meso, like any new meso. It used to start from the original meso’s first week — the same workouts it copied — so a later day could start from an earlier day’s numbers.',
  ] },
  { v: '1.22.2', title: 'Safer Replace', items: [
    '<b>Replace an exercise</b> now asks before removing the sets you already logged, waits until that exercise’s sets have synced, won’t start without signal, and puts your sets back if the switch fails part-way.',
  ] },
  { v: '1.22.1', title: 'Hybrid Athlete, and fixing a rating fixes the muscle', items: [
    '<b>Hybrid Soccer is now Hybrid Athlete.</b> Same mode, better name: lifting to build and keep muscle alongside any sport or athletic training.',
    '<b>Joint pain follows your corrections.</b> The muscle’s joint pain is the worst of today’s exercises — now also when you lower one. Fix a mistaken “A lot” to “None” and the muscle drops with it (before, it could only go up). Skipping a rated exercise takes it out too. A joint pain you entered for the muscle yourself is kept.',
  ] },
  { v: '1.22.0', title: 'Hybrid Athlete mode', items: [
    '<b>New mode: Hybrid Athlete.</b> When you build a meso, pick it next to Hypertrophy, Strength and Athletic. For lifting alongside any sport — it keeps building muscle while you get game-fit: fewer leg sets, most upper-body sets, legs 3 reps short, and your ratings can trim sets but never add them — the note after a rating tells you when that happened.',
    '<b>Make a Hybrid Athlete version…</b> on a meso copies it — same days, same exercises in the same order, and everything you’ve already logged — then switches it to Hybrid Athlete mode for the weeks you haven’t started, keeping as many sets as it can for muscle. Your original meso is paused, untouched, and one tap brings it back.',
    '<b>Switch any time:</b> a paused meso shows “Switch to this program”. Each workout you did counts once in your stats and records, whichever version you’re on.',
    '<b>Conditioning on hybrid days:</b> easy cardio to start, then short accelerations and jumps only after you turn on “Cleared for impact”. Log minutes, effort and how you felt the next day — feeling worse pauses impact work.',
  ] },
  { v: '1.21.20', title: 'Fewer repeat questions, steadier screen', items: [
    '<b>Rating a muscle:</b> joint pain isn’t asked twice anymore — the muscle uses the worst joint pain from its exercises today. Workload is still asked (all the sets together can feel harder than any one exercise), but it starts on your hardest exercise, so most days it’s already right.',
    '<b>No more jumping:</b> logging the first set of the next exercise keeps your screen where it is instead of sliding past it.',
    '<b>Searching in Replace / Add an exercise:</b> the list now sits above the keyboard and stays put while you type.',
    '<b>Weights fill in:</b> type set 1’s weight and the later sets follow — now also for exercises with no history yet. A weight you typed yourself on a later set is never changed.',
  ] },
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
