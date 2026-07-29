(() => {
  "use strict";

  const APP_KEY = "liftlog_v2_data";
  const OLD_APP_KEY = "liftlog_data_v1";
  const SCHEMA_VERSION = 11;
  const APP_VERSION = "11.0.0";

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
  const clone = value => JSON.parse(JSON.stringify(value));
  const uid = () => (globalThis.crypto?.randomUUID?.() || `id-${Date.now()}-${Math.random().toString(16).slice(2)}`);
  const number = value => Number.isFinite(Number(value)) ? Number(value) : 0;
  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
  const escapeHtml = (value = "") => String(value).replace(/[&<>'"]/g, char => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", "'": "&#39;", '"': "&quot;"
  })[char]);
  const localDate = (date = new Date()) => {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, "0");
    const d = String(date.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  };
  const localTime = (date = new Date()) => `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
  const previousLocalDate = (date = new Date()) => { const copy = new Date(date); copy.setDate(copy.getDate() - 1); return localDate(copy); };
  const parseLocalDate = value => {
    if (!value) return new Date();
    const [y, m, d] = value.split("-").map(Number);
    return new Date(y, m - 1, d);
  };
  const formatDate = (value, options = { month: "short", day: "numeric", year: "numeric" }) => parseLocalDate(value).toLocaleDateString(undefined, options);
  const formatCompactDate = value => formatDate(value, { month: "short", day: "numeric" });
  const formatTime = value => {
    if (!value) return "";
    const [h, m] = value.split(":").map(Number);
    const date = new Date(); date.setHours(h, m, 0, 0);
    return date.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  };
  const formatDuration = seconds => {
    const total = Math.max(0, Math.floor(number(seconds)));
    const hours = Math.floor(total / 3600);
    const minutes = Math.floor((total % 3600) / 60);
    const secs = total % 60;
    return hours ? `${hours}:${String(minutes).padStart(2, "0")}:${String(secs).padStart(2, "0")}` : `${minutes}:${String(secs).padStart(2, "0")}`;
  };
  const formatNumber = value => Math.round(number(value)).toLocaleString();
  const median = values => {
    const sorted = values.map(number).filter(value => value > 0).sort((a, b) => a - b);
    if (!sorted.length) return 0;
    const middle = Math.floor(sorted.length / 2);
    return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
  };
  const weightedAverage = (values, weights) => {
    const totalWeight = weights.reduce((sum, weight) => sum + number(weight), 0);
    return totalWeight ? values.reduce((sum, value, index) => sum + number(value) * number(weights[index]), 0) / totalWeight : 0;
  };
  const e1rm = (weight, reps) => {
    const w = number(weight), r = number(reps);
    if (!w || !r) return 0;
    return r === 1 ? w : w * (1 + r / 30);
  };
  const REP_MAX_TABLE = Object.freeze([
    { reps: 12, percent: .65 }, { reps: 10, percent: .70 }, { reps: 8, percent: .75 }, { reps: 6, percent: .78 },
    { reps: 5, percent: .80 }, { reps: 4, percent: .83 }, { reps: 3, percent: .85 }, { reps: 2, percent: .90 }
  ]);
  const repMaxPercent = reps => {
    const target = clamp(number(reps) || 5, 1, 12);
    if (target <= 1) return 1;
    const exact = REP_MAX_TABLE.find(item => item.reps === target);
    if (exact) return exact.percent;
    const ascending = [{ reps: 1, percent: 1 }, ...REP_MAX_TABLE].sort((a, b) => a.reps - b.reps);
    const upperIndex = ascending.findIndex(item => item.reps > target);
    if (upperIndex < 1) return ascending.at(-1).percent;
    const lower = ascending[upperIndex - 1], upper = ascending[upperIndex];
    const share = (target - lower.reps) / (upper.reps - lower.reps);
    return lower.percent + (upper.percent - lower.percent) * share;
  };
  const convertWeightUnit = (value, fromUnit, toUnit) => {
    const amount = number(value);
    if (!amount || !fromUnit || fromUnit === toUnit) return amount;
    return fromUnit === "kg" ? amount * 2.2046226218 : amount / 2.2046226218;
  };
  const hasLoggedReps = set => String(set?.reps ?? "").trim().length > 0;
  const parseTargetReps = value => {
    const match = String(value || "").match(/\d+/);
    return match ? number(match[0]) : 0;
  };
  const dayNames = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  const DEFAULT_EXERCISES = [
    ["Back Squat", "Lower Body", "Barbell"], ["Front Squat", "Lower Body", "Barbell"], ["Box Squat", "Lower Body", "Barbell"],
    ["Deadlift", "Lower Body", "Barbell"], ["Trap Bar Deadlift", "Lower Body", "Trap Bar"], ["Romanian Deadlift", "Lower Body", "Barbell"],
    ["Good Morning", "Lower Body", "Barbell"], ["Barbell Hip Thrust", "Lower Body", "Barbell"], ["Bulgarian Split Squat", "Lower Body", "Dumbbell"],
    ["Reverse Lunge", "Lower Body", "Dumbbell"], ["Walking Lunge", "Lower Body", "Dumbbell"], ["Step-Up", "Lower Body", "Dumbbell"],
    ["Leg Press", "Lower Body", "Machine"], ["Pendulum Squat", "Lower Body", "Machine"], ["Hack Squat", "Lower Body", "Machine"],
    ["Leg Extension", "Lower Body", "Machine"], ["Seated Hamstring Curl", "Lower Body", "Machine"], ["Lying Hamstring Curl", "Lower Body", "Machine"],
    ["Calf Raise", "Lower Body", "Machine"], ["Nordic Hamstring Curl", "Lower Body", "Bodyweight"],
    ["Bench Press", "Upper Body", "Barbell"], ["Incline Bench Press", "Upper Body", "Barbell"], ["Close-Grip Bench Press", "Upper Body", "Barbell"],
    ["Overhead Press", "Upper Body", "Barbell"], ["Push Press", "Upper Body", "Barbell"], ["Barbell Row", "Upper Body", "Barbell"],
    ["Dumbbell Bench Press", "Upper Body", "Dumbbell"], ["Incline Dumbbell Press", "Upper Body", "Dumbbell"], ["Dumbbell Shoulder Press", "Upper Body", "Dumbbell"],
    ["One-Arm Dumbbell Row", "Upper Body", "Dumbbell"], ["Chest-Supported Row", "Upper Body", "Dumbbell"], ["Lat Pulldown", "Upper Body", "Machine"],
    ["Seated Cable Row", "Upper Body", "Cable"], ["Single-Arm Cable Row", "Upper Body", "Cable"], ["Face Pull", "Upper Body", "Cable"],
    ["Cable Fly", "Upper Body", "Cable"], ["Lateral Raise", "Upper Body", "Dumbbell"], ["Rear Delt Fly", "Upper Body", "Dumbbell"],
    ["Pull-Up", "Upper Body", "Bodyweight"], ["Chin-Up", "Upper Body", "Bodyweight"], ["Dip", "Upper Body", "Bodyweight"],
    ["Push-Up", "Upper Body", "Bodyweight"], ["Barbell Curl", "Upper Body", "Barbell"], ["Dumbbell Curl", "Upper Body", "Dumbbell"],
    ["Hammer Curl", "Upper Body", "Dumbbell"], ["Triceps Pushdown", "Upper Body", "Cable"], ["Skull Crusher", "Upper Body", "Barbell"],
    ["Power Clean", "Olympic / Power", "Barbell"], ["Hang Power Clean", "Olympic / Power", "Barbell"], ["Clean Pull", "Olympic / Power", "Barbell"],
    ["Power Snatch", "Olympic / Power", "Barbell"], ["Hang Power Snatch", "Olympic / Power", "Barbell"], ["Snatch Pull", "Olympic / Power", "Barbell"],
    ["High Pull", "Olympic / Power", "Barbell"], ["Jump Squat", "Olympic / Power", "Barbell"], ["Box Jump", "Olympic / Power", "Bodyweight"],
    ["Broad Jump", "Olympic / Power", "Bodyweight"], ["Kettlebell Swing", "Olympic / Power", "Kettlebell"],
    ["Standing Discus Drill", "Throws", "Discus"], ["South African Discus Drill", "Throws", "Discus"], ["Full Discus Throw", "Throws", "Discus"],
    ["Standing Shot Put", "Throws", "Shot Put"], ["Full Shot Put Throw", "Throws", "Shot Put"], ["Rotational Medicine Ball Throw", "Throws", "Medicine Ball"],
    ["Medicine Ball Scoop Toss", "Throws", "Medicine Ball"], ["Overhead Backward Medicine Ball Throw", "Throws", "Medicine Ball"],
    ["Pallof Press", "Core", "Cable"], ["Cable Chop", "Core", "Cable"], ["Cable Lift", "Core", "Cable"],
    ["Ab Wheel Rollout", "Core", "Ab Wheel"], ["Hanging Leg Raise", "Core", "Bodyweight"], ["Plank", "Core", "Bodyweight"],
    ["Side Plank", "Core", "Bodyweight"], ["Dead Bug", "Core", "Bodyweight"], ["Bird Dog", "Core", "Bodyweight"],
    ["Bike", "Conditioning", "Cardio"], ["Row Erg", "Conditioning", "Cardio"], ["Treadmill", "Conditioning", "Cardio"],
    ["Sled Push", "Conditioning", "Sled"], ["Farmer Carry", "Conditioning", "Dumbbell"], ["Tempo Run", "Conditioning", "Running"],
    ["Hip Mobility", "Mobility / Recovery", "Bodyweight"], ["Thoracic Rotation", "Mobility / Recovery", "Bodyweight"],
    ["Shoulder Mobility", "Mobility / Recovery", "Band"], ["Band External Rotation", "Mobility / Recovery", "Band"],
    ["Foam Rolling", "Mobility / Recovery", "Foam Roller"]
  ];

  const ADDITIONAL_EXERCISES = [
    [
      "Pause Squat",
      "Lower Body",
      "Barbell"
    ],
    [
      "Tempo Squat",
      "Lower Body",
      "Barbell"
    ],
    [
      "Safety Bar Squat",
      "Lower Body",
      "Safety Bar"
    ],
    [
      "Goblet Squat",
      "Lower Body",
      "Dumbbell"
    ],
    [
      "Belt Squat",
      "Lower Body",
      "Machine"
    ],
    [
      "Sumo Deadlift",
      "Lower Body",
      "Barbell"
    ],
    [
      "Single-Leg Romanian Deadlift",
      "Lower Body",
      "Dumbbell"
    ],
    [
      "Stiff-Leg Deadlift",
      "Lower Body",
      "Barbell"
    ],
    [
      "45-Degree Back Extension",
      "Lower Body",
      "Machine"
    ],
    [
      "Reverse Hyperextension",
      "Lower Body",
      "Machine"
    ],
    [
      "Glute Bridge",
      "Lower Body",
      "Barbell"
    ],
    [
      "Cable Pull-Through",
      "Lower Body",
      "Cable"
    ],
    [
      "Front-Foot Elevated Split Squat",
      "Lower Body",
      "Dumbbell"
    ],
    [
      "Forward Lunge",
      "Lower Body",
      "Dumbbell"
    ],
    [
      "Lateral Lunge",
      "Lower Body",
      "Dumbbell"
    ],
    [
      "Cossack Squat",
      "Lower Body",
      "Bodyweight"
    ],
    [
      "Single-Leg Press",
      "Lower Body",
      "Machine"
    ],
    [
      "Smith Machine Squat",
      "Lower Body",
      "Smith Machine"
    ],
    [
      "Single-Leg Extension",
      "Lower Body",
      "Machine"
    ],
    [
      "Standing Hamstring Curl",
      "Lower Body",
      "Machine"
    ],
    [
      "Glute-Ham Raise",
      "Lower Body",
      "Machine"
    ],
    [
      "Standing Calf Raise",
      "Lower Body",
      "Machine"
    ],
    [
      "Seated Calf Raise",
      "Lower Body",
      "Machine"
    ],
    [
      "Tibialis Raise",
      "Lower Body",
      "Bodyweight"
    ],
    [
      "Hip Abduction",
      "Lower Body",
      "Machine"
    ],
    [
      "Hip Adduction",
      "Lower Body",
      "Machine"
    ],
    [
      "Pause Bench Press",
      "Chest",
      "Barbell"
    ],
    [
      "Decline Bench Press",
      "Chest",
      "Barbell"
    ],
    [
      "Spoto Press",
      "Chest",
      "Barbell"
    ],
    [
      "Floor Press",
      "Chest",
      "Barbell"
    ],
    [
      "Smith Machine Bench Press",
      "Chest",
      "Smith Machine"
    ],
    [
      "Smith Machine Incline Press",
      "Chest",
      "Smith Machine"
    ],
    [
      "Decline Dumbbell Press",
      "Chest",
      "Dumbbell"
    ],
    [
      "Dumbbell Floor Press",
      "Chest",
      "Dumbbell"
    ],
    [
      "Neutral-Grip Dumbbell Press",
      "Chest",
      "Dumbbell"
    ],
    [
      "Machine Chest Press",
      "Chest",
      "Machine"
    ],
    [
      "Incline Machine Press",
      "Chest",
      "Machine"
    ],
    [
      "Plate-Loaded Chest Press",
      "Chest",
      "Machine"
    ],
    [
      "Low-to-High Cable Fly",
      "Chest",
      "Cable"
    ],
    [
      "High-to-Low Cable Fly",
      "Chest",
      "Cable"
    ],
    [
      "Pec Deck",
      "Chest",
      "Machine"
    ],
    [
      "Dumbbell Fly",
      "Chest",
      "Dumbbell"
    ],
    [
      "Deficit Push-Up",
      "Chest",
      "Bodyweight"
    ],
    [
      "Weighted Push-Up",
      "Chest",
      "Bodyweight"
    ],
    [
      "Pendlay Row",
      "Back",
      "Barbell"
    ],
    [
      "Meadows Row",
      "Back",
      "Barbell"
    ],
    [
      "T-Bar Row",
      "Back",
      "Machine"
    ],
    [
      "Chest-Supported T-Bar Row",
      "Back",
      "Machine"
    ],
    [
      "Seal Row",
      "Back",
      "Barbell"
    ],
    [
      "Machine High Row",
      "Back",
      "Machine"
    ],
    [
      "Machine Low Row",
      "Back",
      "Machine"
    ],
    [
      "Wide-Grip Cable Row",
      "Back",
      "Cable"
    ],
    [
      "Wide-Grip Lat Pulldown",
      "Back",
      "Machine"
    ],
    [
      "Neutral-Grip Lat Pulldown",
      "Back",
      "Machine"
    ],
    [
      "Single-Arm Lat Pulldown",
      "Back",
      "Cable"
    ],
    [
      "Straight-Arm Pulldown",
      "Back",
      "Cable"
    ],
    [
      "Dumbbell Pullover",
      "Back",
      "Dumbbell"
    ],
    [
      "Machine Pullover",
      "Back",
      "Machine"
    ],
    [
      "Weighted Pull-Up",
      "Back",
      "Bodyweight"
    ],
    [
      "Neutral-Grip Pull-Up",
      "Back",
      "Bodyweight"
    ],
    [
      "Inverted Row",
      "Back",
      "Bodyweight"
    ],
    [
      "Preacher Pull",
      "Back",
      "Cable"
    ],
    [
      "Preacher Pulls",
      "Back",
      "Cable"
    ],
    [
      "Seated Barbell Press",
      "Shoulders",
      "Barbell"
    ],
    [
      "Arnold Press",
      "Shoulders",
      "Dumbbell"
    ],
    [
      "Machine Shoulder Press",
      "Shoulders",
      "Machine"
    ],
    [
      "Landmine Press",
      "Shoulders",
      "Barbell"
    ],
    [
      "Single-Arm Landmine Press",
      "Shoulders",
      "Barbell"
    ],
    [
      "Cable Lateral Raise",
      "Shoulders",
      "Cable"
    ],
    [
      "Machine Lateral Raise",
      "Shoulders",
      "Machine"
    ],
    [
      "Lean-Away Lateral Raise",
      "Shoulders",
      "Cable"
    ],
    [
      "Front Raise",
      "Shoulders",
      "Dumbbell"
    ],
    [
      "Reverse Pec Deck",
      "Shoulders",
      "Machine"
    ],
    [
      "Cable Rear Delt Fly",
      "Shoulders",
      "Cable"
    ],
    [
      "Upright Row",
      "Shoulders",
      "Barbell"
    ],
    [
      "Dumbbell Shrug",
      "Shoulders",
      "Dumbbell"
    ],
    [
      "Barbell Shrug",
      "Shoulders",
      "Barbell"
    ],
    [
      "EZ-Bar Curl",
      "Biceps",
      "EZ Bar"
    ],
    [
      "Alternating Dumbbell Curl",
      "Biceps",
      "Dumbbell"
    ],
    [
      "Incline Dumbbell Curl",
      "Biceps",
      "Dumbbell"
    ],
    [
      "Cross-Body Hammer Curl",
      "Biceps",
      "Dumbbell"
    ],
    [
      "Rope Hammer Curl",
      "Biceps",
      "Cable"
    ],
    [
      "Preacher Curl",
      "Biceps",
      "EZ Bar"
    ],
    [
      "Dumbbell Preacher Curl",
      "Biceps",
      "Dumbbell"
    ],
    [
      "Single-Arm Preacher Curl",
      "Biceps",
      "Dumbbell"
    ],
    [
      "Machine Preacher Curl",
      "Biceps",
      "Machine"
    ],
    [
      "Cable Preacher Curl",
      "Biceps",
      "Cable"
    ],
    [
      "Spider Curl",
      "Biceps",
      "EZ Bar"
    ],
    [
      "Concentration Curl",
      "Biceps",
      "Dumbbell"
    ],
    [
      "Bayesian Cable Curl",
      "Biceps",
      "Cable"
    ],
    [
      "High Cable Curl",
      "Biceps",
      "Cable"
    ],
    [
      "Reverse Curl",
      "Biceps",
      "EZ Bar"
    ],
    [
      "Zottman Curl",
      "Biceps",
      "Dumbbell"
    ],
    [
      "Drag Curl",
      "Biceps",
      "Barbell"
    ],
    [
      "Rope Pushdown",
      "Triceps",
      "Cable"
    ],
    [
      "Reverse-Grip Pushdown",
      "Triceps",
      "Cable"
    ],
    [
      "Single-Arm Pushdown",
      "Triceps",
      "Cable"
    ],
    [
      "Overhead Cable Triceps Extension",
      "Triceps",
      "Cable"
    ],
    [
      "Dumbbell Overhead Triceps Extension",
      "Triceps",
      "Dumbbell"
    ],
    [
      "JM Press",
      "Triceps",
      "Barbell"
    ],
    [
      "Tate Press",
      "Triceps",
      "Dumbbell"
    ],
    [
      "Rolling Dumbbell Triceps Extension",
      "Triceps",
      "Dumbbell"
    ],
    [
      "Triceps Kickback",
      "Triceps",
      "Dumbbell"
    ],
    [
      "Bench Dip",
      "Triceps",
      "Bodyweight"
    ],
    [
      "Close-Grip Push-Up",
      "Triceps",
      "Bodyweight"
    ],
    [
      "Clean High Pull",
      "Olympic / Power",
      "Barbell"
    ],
    [
      "Muscle Clean",
      "Olympic / Power",
      "Barbell"
    ],
    [
      "Clean and Jerk",
      "Olympic / Power",
      "Barbell"
    ],
    [
      "Push Jerk",
      "Olympic / Power",
      "Barbell"
    ],
    [
      "Split Jerk",
      "Olympic / Power",
      "Barbell"
    ],
    [
      "Trap Bar Jump",
      "Olympic / Power",
      "Trap Bar"
    ],
    [
      "Seated Box Jump",
      "Plyometrics",
      "Bodyweight"
    ],
    [
      "Countermovement Box Jump",
      "Plyometrics",
      "Bodyweight"
    ],
    [
      "Single-Leg Box Jump",
      "Plyometrics",
      "Bodyweight"
    ],
    [
      "Lateral Box Jump",
      "Plyometrics",
      "Bodyweight"
    ],
    [
      "Depth Jump",
      "Plyometrics",
      "Bodyweight"
    ],
    [
      "Drop Jump",
      "Plyometrics",
      "Bodyweight"
    ],
    [
      "Depth Drop",
      "Plyometrics",
      "Bodyweight"
    ],
    [
      "Standing Triple Jump",
      "Plyometrics",
      "Bodyweight"
    ],
    [
      "Hurdle Hop",
      "Plyometrics",
      "Bodyweight"
    ],
    [
      "Continuous Hurdle Hop",
      "Plyometrics",
      "Bodyweight"
    ],
    [
      "Pogo Jump",
      "Plyometrics",
      "Bodyweight"
    ],
    [
      "Single-Leg Pogo",
      "Plyometrics",
      "Bodyweight"
    ],
    [
      "Lateral Pogo",
      "Plyometrics",
      "Bodyweight"
    ],
    [
      "Tuck Jump",
      "Plyometrics",
      "Bodyweight"
    ],
    [
      "Split Squat Jump",
      "Plyometrics",
      "Bodyweight"
    ],
    [
      "Skater Jump",
      "Plyometrics",
      "Bodyweight"
    ],
    [
      "Lateral Bound",
      "Plyometrics",
      "Bodyweight"
    ],
    [
      "Single-Leg Bound",
      "Plyometrics",
      "Bodyweight"
    ],
    [
      "Alternating Bound",
      "Plyometrics",
      "Bodyweight"
    ],
    [
      "Power Skip",
      "Plyometrics",
      "Bodyweight"
    ],
    [
      "Medicine Ball Chest Pass",
      "Plyometrics",
      "Medicine Ball"
    ],
    [
      "Medicine Ball Overhead Slam",
      "Plyometrics",
      "Medicine Ball"
    ],
    [
      "Plyometric Push-Up",
      "Plyometrics",
      "Bodyweight"
    ],
    [
      "Depth Push-Up",
      "Plyometrics",
      "Bodyweight"
    ],
    [
      "10-Yard Sprint",
      "Plyometrics",
      "Running"
    ],
    [
      "20-Yard Sprint",
      "Plyometrics",
      "Running"
    ],
    [
      "Half-Turn Discus Drill",
      "Throws",
      "Discus"
    ],
    [
      "Wheel Drill",
      "Throws",
      "Discus"
    ],
    [
      "Entry Drill",
      "Throws",
      "Discus"
    ],
    [
      "Middle-to-Finish Discus Drill",
      "Throws",
      "Discus"
    ],
    [
      "Non-Reverse Discus Throw",
      "Throws",
      "Discus"
    ],
    [
      "Reverse Discus Throw",
      "Throws",
      "Discus"
    ],
    [
      "Light Discus Throw",
      "Throws",
      "Discus"
    ],
    [
      "Heavy Discus Throw",
      "Throws",
      "Discus"
    ],
    [
      "Discus Line Drill",
      "Throws",
      "Discus"
    ],
    [
      "Discus Release Drill",
      "Throws",
      "Discus"
    ],
    [
      "Power Position Shot Put",
      "Throws",
      "Shot Put"
    ],
    [
      "Half-Turn Shot Put Drill",
      "Throws",
      "Shot Put"
    ],
    [
      "South African Shot Put Drill",
      "Throws",
      "Shot Put"
    ],
    [
      "Rotational Shot Put Drill",
      "Throws",
      "Shot Put"
    ],
    [
      "Glide Shot Put Drill",
      "Throws",
      "Shot Put"
    ],
    [
      "Light Shot Put Throw",
      "Throws",
      "Shot Put"
    ],
    [
      "Heavy Shot Put Throw",
      "Throws",
      "Shot Put"
    ],
    [
      "Step-Behind Medicine Ball Throw",
      "Throws",
      "Medicine Ball"
    ],
    [
      "Shot-Put Medicine Ball Throw",
      "Throws",
      "Medicine Ball"
    ],
    [
      "Underhand Forward Medicine Ball Throw",
      "Throws",
      "Medicine Ball"
    ],
    [
      "Kneeling Rotational Medicine Ball Throw",
      "Throws",
      "Medicine Ball"
    ],
    [
      "Seated Rotational Medicine Ball Throw",
      "Throws",
      "Medicine Ball"
    ],
    [
      "Tall-Kneeling Pallof Press",
      "Core",
      "Cable"
    ],
    [
      "Half-Kneeling Pallof Press",
      "Core",
      "Cable"
    ],
    [
      "Landmine Rotation",
      "Core",
      "Barbell"
    ],
    [
      "Russian Twist",
      "Core",
      "Medicine Ball"
    ],
    [
      "Hanging Knee Raise",
      "Core",
      "Bodyweight"
    ],
    [
      "Reverse Crunch",
      "Core",
      "Bodyweight"
    ],
    [
      "Cable Crunch",
      "Core",
      "Cable"
    ],
    [
      "Decline Sit-Up",
      "Core",
      "Bodyweight"
    ],
    [
      "Copenhagen Plank",
      "Core",
      "Bodyweight"
    ],
    [
      "Suitcase Carry",
      "Core",
      "Dumbbell"
    ],
    [
      "Front Rack Carry",
      "Core",
      "Kettlebell"
    ],
    [
      "Assault Bike",
      "Conditioning",
      "Cardio"
    ],
    [
      "Ski Erg",
      "Conditioning",
      "Cardio"
    ],
    [
      "Incline Treadmill Walk",
      "Conditioning",
      "Cardio"
    ],
    [
      "Sled Drag",
      "Conditioning",
      "Sled"
    ],
    [
      "Backward Sled Drag",
      "Conditioning",
      "Sled"
    ],
    [
      "Hill Sprint",
      "Conditioning",
      "Running"
    ],
    [
      "Jump Rope",
      "Conditioning",
      "Jump Rope"
    ],
    [
      "90/90 Hip Switch",
      "Mobility / Recovery",
      "Bodyweight"
    ],
    [
      "Hip Flexor Stretch",
      "Mobility / Recovery",
      "Bodyweight"
    ],
    [
      "Adductor Rockback",
      "Mobility / Recovery",
      "Bodyweight"
    ],
    [
      "Ankle Mobility",
      "Mobility / Recovery",
      "Bodyweight"
    ],
    [
      "Open Book Rotation",
      "Mobility / Recovery",
      "Bodyweight"
    ],
    [
      "Band Pull-Apart",
      "Mobility / Recovery",
      "Band"
    ],
    [
      "Scapular Push-Up",
      "Mobility / Recovery",
      "Bodyweight"
    ],
    [
      "Easy Recovery Walk",
      "Mobility / Recovery",
      "Walking"
    ]
  ];


  const V4_EXERCISES = [
    ["Hammer Throw", "Throws", "Hammer"], ["Full Hammer Throw", "Throws", "Hammer"], ["Hammer Winds", "Throws", "Hammer"],
    ["Hammer Entry Drill", "Throws", "Hammer"], ["One-Turn Hammer Drill", "Throws", "Hammer"], ["Two-Turn Hammer Drill", "Throws", "Hammer"],
    ["Three-Turn Hammer Drill", "Throws", "Hammer"], ["Hammer Release Drill", "Throws", "Hammer"], ["Heel-Toe Turn Drill", "Throws", "Hammer"],
    ["Weight Throw", "Throws", "Weight"], ["Full Weight Throw", "Throws", "Weight"], ["Weight Throw Winds", "Throws", "Weight"],
    ["One-Turn Weight Drill", "Throws", "Weight"], ["Two-Turn Weight Drill", "Throws", "Weight"], ["Weight Throw Release Drill", "Throws", "Weight"],
    ["Weight Throw Stand Throw", "Throws", "Weight"], ["Hammer Counter Drill", "Throws", "Hammer"], ["Hammer Orbit Drill", "Throws", "Hammer"],
    ["Discus Power Throw", "Throws", "Discus"], ["Shot Put Power Throw", "Throws", "Shot Put"], ["Competition Throws", "Throws", "Mixed"],
    ["Low Box Jump", "Plyometrics", "Bodyweight"], ["High Box Jump", "Plyometrics", "Bodyweight"], ["Depth Drop to Box Jump", "Plyometrics", "Bodyweight"],
    ["Medicine Ball Chest Pass", "Plyometrics", "Medicine Ball"], ["Chest Pass to Wall", "Plyometrics", "Medicine Ball"], ["Squat Jump", "Plyometrics", "Bodyweight"],
    ["Box Jump to Stick", "Plyometrics", "Bodyweight"], ["Countermovement Jump", "Plyometrics", "Bodyweight"], ["Explosive Push-Up", "Plyometrics", "Bodyweight"],
    ["Cable Preacher Curl", "Biceps", "Cable"], ["Single-Arm Preacher Curl", "Biceps", "Dumbbell"], ["Spider Curl", "Biceps", "Dumbbell"],
    ["JM Press", "Triceps", "Barbell"], ["Cross-Body Cable Extension", "Triceps", "Cable"], ["Machine Lateral Raise", "Shoulders", "Machine"]
  ];

  const SUBSTITUTE_LIBRARY = {
    "Medicine Ball Chest Pass": ["Explosive Push-Up", "Plyometric Push-Up", "Chest Pass to Wall", "Push Press", "Power Clean"],
    "Explosive Push-Up": ["Medicine Ball Chest Pass", "Plyometric Push-Up", "Chest Pass to Wall", "Push Press", "Power Clean"],
    "Plyometric Push-Up": ["Medicine Ball Chest Pass", "Explosive Push-Up", "Chest Pass to Wall", "Push Press", "Power Clean"],
    "Box Jump to Stick": ["Hang Power Snatch", "Power Snatch", "Hang Power Clean", "Power Clean", "Broad Jump", "Countermovement Jump"],
    "Box Jump": ["Hang Power Snatch", "Power Snatch", "Hang Power Clean", "Power Clean", "Broad Jump", "Depth Jump"],
    "Broad Jump": ["Hang Power Clean", "Power Clean", "Hang Power Snatch", "Box Jump", "Countermovement Jump", "Power Snatch"],
    "Power Clean": ["Hang Power Clean", "Hang Power Snatch", "Power Snatch", "Clean High Pull", "Box Jump", "Broad Jump"],
    "Hang Power Clean": ["Power Clean", "Hang Power Snatch", "Power Snatch", "High Pull", "Box Jump", "Broad Jump"],
    "Hang Power Snatch": ["Hang Power Clean", "Power Clean", "Power Snatch", "High Pull", "Box Jump", "Broad Jump"],
    "Power Snatch": ["Hang Power Snatch", "Power Clean", "Hang Power Clean", "High Pull", "Box Jump", "Broad Jump"],
    "Bench Press": ["Incline Bench Press", "Close-Grip Bench Press", "Dumbbell Bench Press", "Push Press"],
    "Back Squat": ["Front Squat", "Box Squat", "Trap Bar Deadlift", "Safety Bar Squat"],
    "Front Squat": ["Back Squat", "Trap Bar Deadlift", "Box Squat", "Safety Bar Squat"],
    "Trap Bar Deadlift": ["Front Squat", "Back Squat", "Box Squat", "Safety Bar Squat"],
    "Push Press": ["Bench Press", "Incline Bench Press", "Close-Grip Bench Press", "Dumbbell Bench Press"]
  };

  const PREP_PROGRAMS = {
    warmup: [
      {
        id: "upper-weight-room",
        title: "Upper Weight-Room Warm-Up",
        description: "The upper-body structure you provided, organized into a guided pre-lift sequence.",
        tags: ["Upper", "Shoulders", "Pressing"],
        steps: [
          { name: "Jump Rope — Moving Feet", duration: 15, cue: "Stay light and let the feet move naturally." },
          { name: "Arm Circles — Forward", duration: 15, cue: "Start small and gradually make the circles larger." },
          { name: "Arm Circles — Backward", duration: 15, cue: "Keep the ribs down and shoulders relaxed." },
          { name: "Jumping Jacks — Normal", duration: 15, cue: "Easy rhythm; do not turn this into conditioning." },
          { name: "Jumping Jacks — Forward & Back", duration: 15, cue: "Split the feet forward and backward while the arms move." },
          { name: "Frog Squats", duration: 25, dosage: "5 reps", cue: "Sit deep, open the hips, then stand tall." },
          { name: "Rocking Plank Circles — Clockwise", duration: 15, cue: "Circle through the shoulders while keeping the trunk braced." },
          { name: "Rocking Plank Circles — Counterclockwise", duration: 15, cue: "Use a smooth circle and stay controlled." },
          { name: "4-Way Hand Slide — Right", duration: 20, dosage: "0° · 90° · 180° · 270°", cue: "Reach the right hand in four directions without twisting hard." },
          { name: "4-Way Hand Slide — Left", duration: 20, dosage: "0° · 90° · 180° · 270°", cue: "Keep the supporting shoulder active." },
          { name: "Push-Up Pattern", duration: 45, dosage: "10 total", cue: "2 wide, 2 narrow, 2 right-forward/left-back, 2 left-forward/right-back, 2 normal." },
          { name: "Criss-Cross Jumps", duration: 15, cue: "Quick feet with a quiet landing." },
          { name: "Line Steps — Forward & Back", duration: 15, cue: "Stay on the balls of the feet and move quickly." }
        ]
      },
      {
        id: "lower-weight-room",
        title: "Lower Weight-Room Warm-Up",
        description: "The lower-body structure you provided, with hips, ankles, landing positions, and quick feet.",
        tags: ["Lower", "Squat", "Hips"],
        steps: [
          { name: "Jump Rope — Moving Feet", duration: 15, cue: "Stay light and relaxed." },
          { name: "Leg Swing Right — Forward & Back", duration: 15, cue: "Hold support and move from the hip." },
          { name: "Leg Swing Left — Forward & Back", duration: 15, cue: "Keep the torso tall." },
          { name: "Leg Swing Right — Side to Side", duration: 15, cue: "Sweep across the body without forcing range." },
          { name: "Leg Swing Left — Side to Side", duration: 15, cue: "Keep the standing foot rooted." },
          { name: "4-Way Lunges — Right", duration: 30, dosage: "0° · 90° · 180° · 270°", cue: "Reach forward, lateral, backward, and across with control." },
          { name: "4-Way Lunges — Left", duration: 30, dosage: "0° · 90° · 180° · 270°", cue: "Push through the whole foot to return." },
          { name: "4-Count Squats", duration: 35, dosage: "5 reps", cue: "Hinge, arms out, squat and rock briefly, then push to stand." },
          { name: "High-Knee Sprint in Place", duration: 15, cue: "Fast contacts and tall posture." },
          { name: "Heel-Lift Sprint in Place", duration: 15, cue: "Quick rhythm; bring the heels up naturally." },
          { name: "Hop to Drop", duration: 20, dosage: "2 reps", cue: "Land in an athletic position and hold." },
          { name: "Hop to Drop — Right Leg", duration: 20, dosage: "2 reps", cue: "Own the landing before standing." },
          { name: "Hop to Drop — Left Leg", duration: 20, dosage: "2 reps", cue: "Keep the knee tracking over the foot." },
          { name: "Hop to Lunge Drop", duration: 25, dosage: "2 reps", cue: "Land softly in a split stance." },
          { name: "Side-to-Side Jumps", duration: 15, cue: "Small, quick contacts over an imaginary line." },
          { name: "Forward-Back Jumps", duration: 15, cue: "Stay springy and quiet." }
        ]
      },
      {
        id: "plyometric-primer",
        title: "Plyometric Primer",
        description: "Raises temperature, prepares landing positions, and builds from low contacts to a few crisp jumps.",
        tags: ["Plyometric", "Speed", "Landing"],
        steps: [
          { name: "Easy Jump Rope", duration: 30, cue: "Relaxed rhythm and low contacts." },
          { name: "Ankle Pogo Hops", duration: 20, cue: "Stiff ankles, small bounce, quiet feet." },
          { name: "Line Hops — Forward & Back", duration: 20, cue: "Quick contacts with minimal knee bend." },
          { name: "Line Hops — Side to Side", duration: 20, cue: "Keep the hips centered." },
          { name: "Power Skips", duration: 25, cue: "Drive one knee and the opposite arm upward." },
          { name: "Bodyweight Squat to Calf Raise", duration: 30, dosage: "6 reps", cue: "Smooth squat, then finish tall through the ankles." },
          { name: "Snap-Down to Stick", duration: 30, dosage: "4 reps", cue: "Drop into an athletic landing and freeze." },
          { name: "Countermovement Jump to Stick", duration: 35, dosage: "3 reps", cue: "Full reset between jumps; quality over fatigue." },
          { name: "Lateral Bound to Stick", duration: 40, dosage: "2 each side", cue: "Cover comfortable distance and control the landing." },
          { name: "Practice Jump at 70–80%", duration: 35, dosage: "2 reps", cue: "Use the pattern from today’s first exercise without chasing max height." }
        ]
      },
      {
        id: "dynamic-throwing",
        title: "Dynamic Throwing Warm-Up",
        description: "A full-body dynamic sequence for discus, shot put, hammer, weight throw, or medicine-ball practice.",
        tags: ["Throws", "Dynamic", "Rotation"],
        steps: [
          { name: "Light Jog or Skips", duration: 30, cue: "Easy pace; raise temperature without fatigue." },
          { name: "Arm Circles — Forward", duration: 15, cue: "Build from small to large circles." },
          { name: "Arm Circles — Backward", duration: 15, cue: "Keep the ribs stacked." },
          { name: "Cross-Body Arm Swings", duration: 20, cue: "Open the upper back and chest." },
          { name: "Walking Lunge with Overhead Reach", duration: 35, cue: "Long posture and controlled steps." },
          { name: "Lateral Lunge Shifts", duration: 30, cue: "Sit into one hip while the opposite leg stays long." },
          { name: "Inchworm to Scapular Push-Up", duration: 35, cue: "Move slowly through the shoulders and hamstrings." },
          { name: "Standing Thoracic Rotations", duration: 25, cue: "Rotate through the upper back, not only the arms." },
          { name: "Hip Turns and Pivots", duration: 25, cue: "Let the feet turn while the hips lead." },
          { name: "Power-Position Rotations", duration: 30, dosage: "4 each direction", cue: "Stay balanced over the middle of the feet." },
          { name: "Dry Entry or South African Rhythm", duration: 40, dosage: "3–4 reps", cue: "Smooth rhythm at about 60–70% speed." },
          { name: "Progressive Shadow Throws", duration: 45, dosage: "3 reps", cue: "Build each rep slightly faster while staying technically clean." }
        ]
      }
    ],
    cooldown: [
      {
        id: "upper-mobility",
        title: "Upper-Body Mobility Reset",
        description: "A short shoulder, chest, lat, and upper-back cooldown after pressing or pulling.",
        tags: ["Upper", "Shoulders", "Recovery"],
        steps: [
          { name: "Easy Walk and Nasal Breathing", duration: 45, cue: "Let the heart rate come down." },
          { name: "Doorway Pec Stretch — Right", duration: 30, cue: "Gentle tension across the chest; do not force the shoulder." },
          { name: "Doorway Pec Stretch — Left", duration: 30, cue: "Keep the ribs down." },
          { name: "Bench Lat Stretch", duration: 40, cue: "Sit the hips back and breathe into the upper back." },
          { name: "Cross-Body Shoulder Stretch — Right", duration: 30, cue: "Pull from above the elbow." },
          { name: "Cross-Body Shoulder Stretch — Left", duration: 30, cue: "Keep the shoulder away from the ear." },
          { name: "Child’s Pose with Side Reach", duration: 45, cue: "Spend half the time reaching each direction." },
          { name: "Slow Thoracic Rotations", duration: 40, cue: "Move through a comfortable range." }
        ]
      },
      {
        id: "lower-mobility",
        title: "Lower-Body Mobility Reset",
        description: "Brings the heart rate down and restores comfortable hip, quad, hamstring, and calf range.",
        tags: ["Lower", "Hips", "Recovery"],
        steps: [
          { name: "Easy Walk and Nasal Breathing", duration: 60, cue: "Relax the shoulders and slow the breathing." },
          { name: "Half-Kneeling Hip-Flexor Stretch — Right", duration: 35, cue: "Tuck the pelvis slightly before shifting forward." },
          { name: "Half-Kneeling Hip-Flexor Stretch — Left", duration: 35, cue: "Stay tall rather than arching the back." },
          { name: "Hamstring Stretch — Right", duration: 35, cue: "Hinge forward with a long spine." },
          { name: "Hamstring Stretch — Left", duration: 35, cue: "Use a mild stretch, not pain." },
          { name: "Figure-Four Glute Stretch — Right", duration: 35, cue: "Breathe and let the hip relax." },
          { name: "Figure-Four Glute Stretch — Left", duration: 35, cue: "Keep the foot relaxed." },
          { name: "Calf Stretch — Right", duration: 30, cue: "Keep the heel down." },
          { name: "Calf Stretch — Left", duration: 30, cue: "Point the toes forward." },
          { name: "Deep Squat Breathing", duration: 45, cue: "Hold support if needed and take slow breaths." }
        ]
      },
      {
        id: "full-body-recovery",
        title: "Full-Body Recovery",
        description: "A balanced cooldown for full-body lifting, conditioning, or days when everything needs a little work.",
        tags: ["Full Body", "Breathing", "Recovery"],
        steps: [
          { name: "Easy Walk", duration: 60, cue: "Gradually bring the effort down." },
          { name: "90/90 Breathing", duration: 60, cue: "Slow inhale, longer exhale, ribs settling down." },
          { name: "World’s Greatest Stretch — Right", duration: 40, cue: "Lunge, rotate gently, and breathe." },
          { name: "World’s Greatest Stretch — Left", duration: 40, cue: "Keep the front foot planted." },
          { name: "Child’s Pose with Lat Reach", duration: 45, cue: "Reach long through both sides." },
          { name: "Supine Figure Four — Right", duration: 35, cue: "Relax the neck and jaw." },
          { name: "Supine Figure Four — Left", duration: 35, cue: "Use gentle pressure." },
          { name: "Open Book Rotation — Right", duration: 35, cue: "Follow the hand with the eyes." },
          { name: "Open Book Rotation — Left", duration: 35, cue: "Keep the knees stacked." }
        ]
      },
      {
        id: "thrower-shoulder-tspine",
        title: "Thrower Shoulder + T-Spine",
        description: "Post-practice recovery for the shoulders, chest, lats, and upper-back rotation used by throwers.",
        tags: ["Throws", "Shoulder", "T-Spine"],
        steps: [
          { name: "Easy Walk and Shakeout", duration: 60, cue: "Relax the hands, jaw, and shoulders." },
          { name: "Cross-Body Shoulder Stretch — Throwing Side", duration: 35, cue: "Gentle pressure above the elbow." },
          { name: "Cross-Body Shoulder Stretch — Opposite Side", duration: 35, cue: "Keep the shoulder blade down." },
          { name: "Wall Lat Stretch — Right", duration: 35, cue: "Sit the hips back and breathe." },
          { name: "Wall Lat Stretch — Left", duration: 35, cue: "Avoid twisting." },
          { name: "Open Book Rotation — Right", duration: 40, cue: "Move slowly and keep the knees together." },
          { name: "Open Book Rotation — Left", duration: 40, cue: "Exhale into the end position." },
          { name: "Forearm Flexor Stretch — Right", duration: 25, cue: "Keep the elbow soft." },
          { name: "Forearm Flexor Stretch — Left", duration: 25, cue: "Use light tension." },
          { name: "Child’s Pose Breathing", duration: 60, cue: "Take slow breaths into the back of the ribs." }
        ]
      },
      {
        id: "hip-ankle-mobility",
        title: "Hip + Ankle Mobility",
        description: "A focused reset after squatting, jumping, sprinting, or throwing.",
        tags: ["Hips", "Ankles", "Lower"],
        steps: [
          { name: "Knee-to-Wall Ankle Rocks — Right", duration: 35, cue: "Keep the heel planted and knee tracking over the toes." },
          { name: "Knee-to-Wall Ankle Rocks — Left", duration: 35, cue: "Use a smooth range." },
          { name: "Adductor Rock-Back — Right", duration: 35, cue: "Keep the long leg planted." },
          { name: "Adductor Rock-Back — Left", duration: 35, cue: "Hinge back without rounding hard." },
          { name: "90/90 Hip Switches", duration: 45, cue: "Rotate under control." },
          { name: "Half-Kneeling Hip-Flexor Stretch — Right", duration: 35, cue: "Squeeze the back-leg glute lightly." },
          { name: "Half-Kneeling Hip-Flexor Stretch — Left", duration: 35, cue: "Stay tall." },
          { name: "Supported Deep Squat", duration: 60, cue: "Shift gently side to side and breathe." }
        ]
      },
      {
        id: "guided-static-stretch",
        title: "Guided Static Stretch",
        description: "A simple full-body stretching sequence for after training, never before explosive work.",
        tags: ["Stretching", "Full Body", "Easy"],
        steps: [
          { name: "Standing Calf Stretch — Right", duration: 30, cue: "Heel down and toes forward." },
          { name: "Standing Calf Stretch — Left", duration: 30, cue: "Keep the back knee comfortable." },
          { name: "Standing Quad Stretch — Right", duration: 30, cue: "Keep the knees close and ribs down." },
          { name: "Standing Quad Stretch — Left", duration: 30, cue: "Hold support if balance is difficult." },
          { name: "Hamstring Stretch — Right", duration: 35, cue: "Hinge at the hips." },
          { name: "Hamstring Stretch — Left", duration: 35, cue: "Stop at mild tension." },
          { name: "Half-Kneeling Hip-Flexor Stretch — Right", duration: 35, cue: "Tuck the pelvis slightly." },
          { name: "Half-Kneeling Hip-Flexor Stretch — Left", duration: 35, cue: "Do not force the low back." },
          { name: "Doorway Chest Stretch", duration: 40, cue: "Use a comfortable shoulder angle." },
          { name: "Cross-Body Shoulder Stretch", duration: 40, cue: "Split the time evenly between sides." },
          { name: "Child’s Pose", duration: 60, cue: "Finish with slow breathing." }
        ]
      }
    ]
  };

  function parseSubstituteNames(value) {
    const source = Array.isArray(value) ? value : String(value || "").split(",");
    const names = source.map(item => typeof item === "string" ? item.trim() : String(item?.name || item?.exerciseName || "").trim()).filter(Boolean);
    const seen = new Set();
    return names.filter(name => { const key = name.toLowerCase(); if (seen.has(key)) return false; seen.add(key); return true; });
  }

  function substituteNamesFor(name, role = "", custom = []) {
    const all = [name, ...parseSubstituteNames(custom), ...(SUBSTITUTE_LIBRARY[name] || [])];
    const seen = new Set();
    return all.map(item => String(item || "").trim()).filter(Boolean).filter(item => { const key = item.toLowerCase(); if (seen.has(key)) return false; seen.add(key); return true; });
  }

  function optionLetter(index = 0) {
    let value = Math.max(0, number(index)), label = "";
    do { label = String.fromCharCode(65 + (value % 26)) + label; value = Math.floor(value / 26) - 1; } while (value >= 0);
    return label;
  }

  function normalizeSubstituteOptions(exercise = {}) {
    const stored = Array.isArray(exercise.substituteOptions) ? exercise.substituteOptions : [];
    const originalName = exercise.originalExerciseName || stored[0]?.name || exercise.name || "Exercise";
    const generated = substituteNamesFor(originalName, exercise.pairRole, exercise.substitutes);
    const names = [...generated, ...stored.map(item => item?.name), exercise.name].filter(Boolean);
    const seen = new Set();
    const options = names.filter(name => { const key = String(name).toLowerCase(); if (seen.has(key)) return false; seen.add(key); return true; }).map(name => {
      const prior = stored.find(item => String(item?.name || "").toLowerCase() === String(name).toLowerCase()) || {};
      return { exerciseId: prior.exerciseId || "", name: String(name), category: prior.category || "", equipment: prior.equipment || "" };
    });
    const currentIndex = Math.max(0, options.findIndex(item => item.name.toLowerCase() === String(exercise.name || originalName).toLowerCase()));
    return { originalExerciseName: originalName, substituteOptions: options, substituteIndex: currentIndex };
  }

  function buildExerciseLibrary() {
    const seen = new Set();
    return [...DEFAULT_EXERCISES, ...ADDITIONAL_EXERCISES, ...V4_EXERCISES]
      .filter(([name]) => {
        const key = name.toLowerCase();
        if (seen.has(key)) return false;
        seen.add(key); return true;
      })
      .map(([name, category, equipment]) => ({ id: uid(), name, category, equipment, custom: false }));
  }

  function findExerciseByNameIn(exercises, name) {
    return exercises.find(exercise => exercise.name.toLowerCase() === String(name || "").toLowerCase());
  }

  function liftItem(exercises, name, sets, reps, restSeconds, notes = "", options = {}) {
    if (notes && typeof notes === "object") { options = notes; notes = ""; }
    return {
      id: uid(), exerciseId: findExerciseByNameIn(exercises, name)?.id || null, exerciseName: name, sets, reps, restSeconds, notes,
      pairGroup: options.pairGroup || "", pairRole: options.pairRole || "", pairCue: options.pairCue || "", substitutes: parseSubstituteNames(options.substitutes)
    };
  }

  function createLiftTemplates(exercises) {
    const i = (name, sets, reps, rest, notes = "", options = {}) => liftItem(exercises, name, sets, reps, rest, notes, options);
    return [
      { id: uid(), builtIn: true, sessionType: "lift", category: "Power", modeTags: ["work", "offseason"], name: "Power Upper Contrast", description: "Explosive upper-body work sprinkled around your heavy press so you stay strong and quick instead of strong and slow.", duration: 75, exercises: [
        i("Medicine Ball Chest Pass", 4, "3", 60, "Explode every rep; full reset between efforts", { pairGroup: "A", pairRole: "Power", pairCue: "A1 chest pass → A2 bench. Rest 45–75 sec between movements, then 2–3 min after bench." }), i("Bench Press", 5, "5", 180, "Use the suggested weight; pair the early sets with the chest passes while bar speed stays crisp", { pairGroup: "A", pairRole: "Strength", pairCue: "A1 chest pass → A2 bench. End the pairing if the explosive reps lose speed." }), i("Barbell Row", 4, "8", 105), i("Push Press", 3, "4", 120, "Fast dip and drive"), i("Neutral-Grip Lat Pulldown", 3, "10", 75), i("Preacher Pull", 3, "10–15", 60), i("Rope Pushdown", 3, "12–15", 60)
      ]},
      { id: uid(), builtIn: true, sessionType: "lift", category: "Strength", modeTags: ["work", "offseason"], name: "Your Bench 5×5 Day", description: "Built around the 5×5 bench work you commonly use, but now with a power primer so the whole session trains force and speed.", duration: 75, exercises: [
        i("Explosive Push-Up", 4, "3", 45, "Fast hands, full reset, stop early if the pop drops", { pairGroup: "A", pairRole: "Power", pairCue: "A1 explosive push-up → A2 bench. Keep every power rep fast." }), i("Bench Press", 5, "5", 180, "Use the suggested weight; stop adding load if sets become a struggle", { pairGroup: "A", pairRole: "Strength", pairCue: "A1 explosive push-up → A2 bench. Rest fully after the bench set." }), i("Barbell Row", 4, "8", 105), i("Incline Dumbbell Press", 3, "10", 90), i("Neutral-Grip Lat Pulldown", 3, "10", 75), i("Preacher Pull", 3, "10–15", 60), i("Rope Pushdown", 3, "12–15", 60)
      ]},
      { id: uid(), builtIn: true, sessionType: "lift", category: "Power", modeTags: ["work", "offseason"], name: "Power Lower Contrast", description: "Pair jumps with your heavy squat pattern so you can train leg strength and explosiveness in the same session.", duration: 70, exercises: [
        i("Box Jump to Stick", 5, "2", 75, "Snap up, land clean, and stop before contacts get sloppy", { pairGroup: "A", pairRole: "Power", pairCue: "A1 jump → A2 squat. Use a box height you can land quietly." }), i("Back Squat", 3, "5", 210, "Heavy but clean; keep the bar moving fast", { pairGroup: "A", pairRole: "Strength", pairCue: "A1 jump → A2 squat. Take full recovery after the squat." }), i("Romanian Deadlift", 3, "8", 150), i("Bulgarian Split Squat", 3, "8", 90, "Each leg"), i("Seated Hamstring Curl", 3, "12", 75), i("Ab Wheel Rollout", 3, "10", 60)
      ]},
      { id: uid(), builtIn: true, sessionType: "lift", category: "Strength", modeTags: ["work", "offseason"], name: "Heavy Lower 3×5", description: "Three hard working sets on the main squat pattern, now opened with a jump primer so you can be strong and quick.", duration: 70, exercises: [
        i("Box Jump", 4, "3", 75, "Clean contacts only; use a height you can stick", { pairGroup: "A", pairRole: "Power", pairCue: "A1 box jump → A2 squat. Stop the jump portion when height or landing quality drops." }), i("Back Squat", 3, "5", 210, "", { pairGroup: "A", pairRole: "Strength", pairCue: "A1 box jump → A2 squat. Keep the squat heavy but controlled." }), i("Romanian Deadlift", 3, "8", 150), i("Bulgarian Split Squat", 3, "8", 90, "Each leg"), i("Seated Hamstring Curl", 3, "12", 75), i("Ab Wheel Rollout", 3, "10", 60)
      ]},
      { id: uid(), builtIn: true, sessionType: "lift", category: "Power", modeTags: ["offseason"], name: "Thrower Power Lift", description: "Explosive work first, then strength and rotational support.", duration: 70, exercises: [
        i("Hang Power Clean", 5, "3", 150, "Fast, crisp reps"), i("Front Squat", 4, "5", 180), i("Push Press", 4, "4", 120), i("Chest-Supported Row", 3, "8", 90), i("Landmine Rotation", 3, "8", 60, "Each side")
      ]},
      { id: uid(), builtIn: true, sessionType: "lift", category: "Strength", modeTags: ["inseason"], name: "In-Season Maintenance Lift", description: "Lower-volume strength and power so the weight room supports throwing instead of draining it.", duration: 50, exercises: [
        i("Hang Power Clean", 4, "3", 150, "Fast and technically clean", { pairGroup: "A", pairRole: "Power", pairCue: "A1 clean → A2 front squat. Keep total volume low in season." }), i("Front Squat", 3, "3", 180, "", { pairGroup: "A", pairRole: "Strength", pairCue: "A1 clean → A2 front squat. Stop before bar speed slows badly." }), i("Bench Press", 3, "4", 150), i("Single-Arm Cable Row", 3, "8", 75, "Each side"), i("Pallof Press", 2, "10", 45, "Each side")
      ]},
      { id: uid(), builtIn: true, sessionType: "lift", category: "Strength", modeTags: ["work"], name: "Construction Week Full Body", description: "A compact full-body session for a physically demanding work week, with a quick power stimulus built in.", duration: 55, exercises: [
        i("Broad Jump", 4, "2", 60, "Max intent, full reset", { pairGroup: "A", pairRole: "Power", pairCue: "A1 broad jump → A2 trap-bar deadlift. Full reset between jumps." }), i("Trap Bar Deadlift", 3, "5", 180, "", { pairGroup: "A", pairRole: "Strength", pairCue: "A1 broad jump → A2 trap-bar deadlift. Do not grind repetitions." }), i("Dumbbell Bench Press", 3, "8", 90), i("Chest-Supported Row", 3, "8", 90), i("Reverse Lunge", 2, "8", 75, "Each leg"), i("Pallof Press", 2, "10", 45)
      ]},
      { id: uid(), builtIn: true, sessionType: "lift", category: "Strength", modeTags: ["exam"], name: "Exam Week 30-Minute Lift", description: "One lower movement, one press, one pull, and core—done before study time disappears.", duration: 30, exercises: [
        i("Front Squat", 3, "5", 120), i("Bench Press", 3, "5", 120), i("Chest-Supported Row", 3, "8", 75), i("Pallof Press", 2, "10", 45)
      ]},
      { id: uid(), builtIn: true, sessionType: "lift", category: "Strength", modeTags: ["exam", "work"], name: "Condensed Strength 20", description: "A very short maintenance lift for a heavy homework or long-work day.", duration: 20, exercises: [
        i("Trap Bar Deadlift", 3, "3", 105), i("Dumbbell Bench Press", 3, "6", 75), i("Chest-Supported Row", 2, "8", 60)
      ]},
      { id: uid(), builtIn: true, sessionType: "lift", category: "Hypertrophy", modeTags: ["offseason"], name: "Upper Bodybuilding", description: "Chest, back, shoulders, and arms with preacher work.", duration: 70, exercises: [
        i("Incline Dumbbell Press", 4, "8–12", 90), i("Chest-Supported T-Bar Row", 4, "8–12", 90), i("Machine Chest Press", 3, "10–15", 75), i("Neutral-Grip Lat Pulldown", 3, "10–15", 75), i("Cable Lateral Raise", 4, "12–20", 45), i("Machine Preacher Curl", 3, "10–15", 60), i("Rope Pushdown", 3, "10–15", 60)
      ]},
      { id: uid(), builtIn: true, sessionType: "lift", category: "Hypertrophy", modeTags: ["offseason"], name: "Back + Biceps Bodybuilding", description: "Back thickness, lat work, preacher pulls, and curls.", duration: 65, exercises: [
        i("Barbell Row", 4, "6–10", 120), i("Neutral-Grip Lat Pulldown", 4, "8–12", 90), i("Chest-Supported T-Bar Row", 3, "10–12", 90), i("Straight-Arm Pulldown", 3, "12–15", 60), i("Preacher Pull", 3, "10–15", 60), i("Preacher Curl", 3, "8–12", 60), i("Hammer Curl", 3, "10–15", 60)
      ]},
      { id: uid(), builtIn: true, sessionType: "lift", category: "Hypertrophy", modeTags: ["offseason"], name: "Lower Bodybuilding", description: "Quads, hamstrings, glutes, and calves without the fatigue of another maximal strength day.", duration: 65, exercises: [
        i("Hack Squat", 4, "8–12", 120), i("Romanian Deadlift", 4, "8–10", 120), i("Leg Press", 3, "12–15", 90), i("Leg Extension", 3, "12–20", 60), i("Seated Hamstring Curl", 3, "10–15", 60), i("Seated Calf Raise", 4, "10–15", 60)
      ]},
      { id: uid(), builtIn: true, sessionType: "lift", category: "Plyometrics", modeTags: ["offseason"], name: "Thrower Plyometrics", description: "Low-rep jumps and medicine-ball throws with full recovery between efforts.", duration: 45, exercises: [
        i("Box Jump", 5, "3", 90, "Stick the landing"), i("Broad Jump", 4, "3", 90), i("Lateral Bound", 3, "5", 60, "Each side"), i("Plyometric Push-Up", 4, "5", 75), i("Rotational Medicine Ball Throw", 4, "4", 75, "Each side")
      ]},
      { id: uid(), builtIn: true, sessionType: "lift", category: "Conditioning", modeTags: ["work", "school", "offseason"], name: "Conditioning + Mobility 30", description: "Low-impact conditioning, loaded carries, and mobility that build work capacity without turning a construction week into another leg day.", duration: 30, exercises: [
        i("Bike", 1, "10 min", 0, "Easy to moderate conversational pace"), i("Sled Push", 6, "20 yd", 60, "Smooth efforts, not all-out"), i("Farmer Carry", 4, "30 yd", 60), i("Hip Mobility", 2, "8 each", 30), i("Thoracic Rotation", 2, "8 each", 30)
      ]},
      { id: uid(), builtIn: true, sessionType: "lift", category: "Recovery", modeTags: ["all"], name: "Recovery + Mobility", description: "Easy movement, hips, thoracic rotation, shoulders, and tissue work.", duration: 30, exercises: [
        i("Bike", 1, "10–15 min", 0, "Easy pace"), i("90/90 Hip Switch", 2, "8", 30), i("Adductor Rockback", 2, "8", 30), i("Open Book Rotation", 2, "8", 30), i("Band Pull-Apart", 2, "15", 30), i("Foam Rolling", 1, "8 min", 0)
      ]}
    ];
  }

  function throwBlock(name, implement, min, max, cue = "", optional = false) {
    return { id: uid(), name, implement, targetMin: min, targetMax: max, cue, optional };
  }

  function createThrowTemplates() {
    return [
      { id: uid(), builtIn: true, sessionType: "throws", category: "Throws", modeTags: ["offseason", "outdoor"], name: "Off-Season Discus Technique", description: "Higher-volume technical practice: entry, middle, and delivery. Most blocks use 4–8 quality attempts instead of gym-style sets and reps.", duration: 70, implement: "Discus", venue: "outdoor", blocks: [
        throwBlock("Entry / line drill", "Discus", 4, 8, "Balanced sweep and patient left side"), throwBlock("South African throws", "Discus", 4, 8, "Build rhythm into the middle"), throwBlock("Non-reverse full throws", "Discus", 4, 8, "Stay grounded through delivery"), throwBlock("Full throws", "Discus", 4, 8, "One cue only; record the best mark")
      ]},
      { id: uid(), builtIn: true, sessionType: "throws", category: "Throws", modeTags: ["offseason", "outdoor"], name: "Off-Season Discus Power", description: "Power-position work, short turns, and a controlled full-throw finish.", duration: 60, implement: "Discus", venue: "outdoor", blocks: [
        throwBlock("Standing power throws", "Discus", 4, 8, "Long arm and finish through the sector"), throwBlock("Middle-to-finish throws", "Discus", 4, 8, "Land balanced and turn the right side"), throwBlock("South African throws", "Discus", 4, 6, "Connect speed without rushing"), throwBlock("Full throws", "Discus", 4, 6, "Quality over quantity")
      ]},
      { id: uid(), builtIn: true, sessionType: "throws", category: "Throws", modeTags: ["work", "outdoor"], name: "Work-Week Discus Short", description: "A 35–45 minute practice for construction weeks when fatigue and time are real constraints.", duration: 40, implement: "Discus", venue: "outdoor", blocks: [
        throwBlock("Standing power throws", "Discus", 4, 6, "Find the finish"), throwBlock("South African throws", "Discus", 4, 6, "Smooth rhythm"), throwBlock("Full throws", "Discus", 4, 6, "Stop when quality drops")
      ]},
      { id: uid(), builtIn: true, sessionType: "throws", category: "Throws", modeTags: ["inseason", "outdoor"], name: "In-Season Discus Quality", description: "Lower-volume practice that protects freshness and emphasizes meet-ready rhythm.", duration: 45, implement: "Discus", venue: "outdoor", blocks: [
        throwBlock("Standing throws", "Discus", 3, 5, "Easy power"), throwBlock("South African throws", "Discus", 3, 5, "Competition rhythm"), throwBlock("Full throws", "Discus", 4, 6, "Finish on a confident throw")
      ]},
      { id: uid(), builtIn: true, sessionType: "throws", category: "Throws", modeTags: ["exam", "outdoor"], name: "Exam Week Throws 25", description: "A short technical touch so exams do not turn into a full week away from the ring.", duration: 25, implement: "Discus", venue: "outdoor", blocks: [
        throwBlock("Standing throws", "Discus", 4, 5, "Relaxed delivery"), throwBlock("South African throws", "Discus", 4, 5, "One technical cue"), throwBlock("Full throws", "Discus", 3, 5, "Leave while movement is sharp")
      ]},
      { id: uid(), builtIn: true, sessionType: "throws", category: "Throws", modeTags: ["offseason", "indoor"], name: "Indoor Weight Throw Technique", description: "Winds, turns, and controlled full throws for indoor season preparation.", duration: 60, implement: "Weight Throw", venue: "indoor", blocks: [
        throwBlock("Weight throw winds", "Weight Throw", 4, 8, "Long orbit and relaxed arms"), throwBlock("One-turn weight drills", "Weight Throw", 4, 8, "Patient entry"), throwBlock("Two-turn weight drills", "Weight Throw", 4, 8, "Accelerate through each turn"), throwBlock("Full weight throws", "Weight Throw", 4, 8, "Balance before speed")
      ]},
      { id: uid(), builtIn: true, sessionType: "throws", category: "Throws", modeTags: ["inseason", "indoor"], name: "Indoor Weight Throw Quality", description: "Meet-season weight practice with lower volume and complete recovery between full throws.", duration: 45, implement: "Weight Throw", venue: "indoor", blocks: [
        throwBlock("Winds and entry", "Weight Throw", 3, 5, "Smooth orbit"), throwBlock("Two-turn throws", "Weight Throw", 3, 5, "Stay centered"), throwBlock("Full weight throws", "Weight Throw", 4, 6, "Competition rhythm")
      ]},
      { id: uid(), builtIn: true, sessionType: "throws", category: "Throws", modeTags: ["offseason", "outdoor"], name: "Hammer Technique Builder", description: "Winds, turns, and full hammer throws tracked attempt by attempt.", duration: 70, implement: "Hammer", venue: "outdoor", blocks: [
        throwBlock("Hammer winds", "Hammer", 4, 8, "Relaxed arms and consistent low point"), throwBlock("One-turn hammer drills", "Hammer", 4, 8, "Heel-toe timing"), throwBlock("Two-turn hammer drills", "Hammer", 4, 8, "Stay connected to the ball"), throwBlock("Full hammer throws", "Hammer", 4, 8, "Build speed gradually")
      ]},
      { id: uid(), builtIn: true, sessionType: "throws", category: "Throws", modeTags: ["inseason", "outdoor"], name: "Hammer Competition Quality", description: "A shorter hammer session for high-quality complete throws.", duration: 50, implement: "Hammer", venue: "outdoor", blocks: [
        throwBlock("Winds + entry", "Hammer", 3, 5, "Set the orbit"), throwBlock("Two-turn throws", "Hammer", 3, 5, "Balanced acceleration"), throwBlock("Full hammer throws", "Hammer", 4, 6, "Competition intent")
      ]},
      { id: uid(), builtIn: true, sessionType: "throws", category: "Throws", modeTags: ["offseason", "outdoor"], name: "Rotational Shot Put Practice", description: "Power position, partial turns, and full rotational throws.", duration: 60, implement: "Shot Put", venue: "outdoor", blocks: [
        throwBlock("Standing power throws", "Shot Put", 4, 8, "Block hard and finish tall"), throwBlock("Half-turn throws", "Shot Put", 4, 8, "Sweep into the middle"), throwBlock("South African throws", "Shot Put", 4, 6, "Connect lower and upper body"), throwBlock("Full rotational throws", "Shot Put", 4, 8, "Record best mark")
      ]},
      { id: uid(), builtIn: true, sessionType: "throws", category: "Throws", modeTags: ["all"], name: "Throws Recovery Technique", description: "Low-intensity drill work for low-readiness days. No chasing distance.", duration: 25, implement: "Mixed", venue: "outdoor", blocks: [
        throwBlock("Easy standing throws", "Mixed", 3, 5, "About 60–70% effort"), throwBlock("Footwork / turn drills", "Mixed", 4, 6, "Smooth and controlled"), throwBlock("Optional full throws", "Mixed", 2, 4, "Stop if timing worsens", true)
      ]}
    ];
  }


  function createLegacyV3Templates(exercises) {
    const i = (name, sets, reps, rest, notes = "") => liftItem(exercises, name, sets, reps, rest, notes);
    const lift = (category, name, description, duration, items, modeTags = ["all"]) => ({
      id: uid(), builtIn: true, legacySource: "V3", sessionType: "lift", category, modeTags, name, description, duration, exercises: items
    });
    const practice = (name, description, duration, implement, venue, blocks, modeTags) => ({
      id: uid(), builtIn: true, legacySource: "V3", sessionType: "throws", category: "Throws", modeTags, name, description, duration, implement, venue, blocks
    });
    return [
      lift("Strength", "Upper Strength", "V3 classic: heavy press and pull work with balanced accessories.", 65, [
        i("Bench Press",5,"5",180), i("Barbell Row",4,"8",120), i("Incline Dumbbell Press",3,"10",90), i("Lat Pulldown",3,"10",90), i("Triceps Pushdown",3,"12",60)
      ], ["work","offseason","school"]),
      lift("Strength", "Lower Strength", "V3 classic: squat-focused strength with posterior-chain work.", 65, [
        i("Back Squat",3,"5",210), i("Romanian Deadlift",3,"8",150), i("Bulgarian Split Squat",3,"8",90,"Each leg"), i("Seated Hamstring Curl",3,"12",75), i("Calf Raise",3,"15",60)
      ], ["work","offseason","school"]),
      lift("Power", "Thrower Power", "V3 classic: explosive lifting and rotational power for throwing athletes.", 60, [
        i("Hang Power Clean",5,"3",150,"Fast, crisp reps"), i("Push Press",4,"4",120), i("Rotational Medicine Ball Throw",4,"5",75,"Each side"), i("Single-Arm Cable Row",3,"8",75,"Each side"), i("Pallof Press",3,"10",60,"Each side")
      ], ["offseason","work"]),
      lift("Strength", "Full Body Strength", "V3 classic: a compact full-body session for busy days.", 55, [
        i("Trap Bar Deadlift",4,"5",180), i("Dumbbell Bench Press",4,"8",105), i("Chest-Supported Row",4,"8",90), i("Reverse Lunge",3,"8",90,"Each leg"), i("Ab Wheel Rollout",3,"10",60)
      ], ["work","school","exam"]),
      lift("Strength", "Off-Season Thrower Strength", "V3 classic: high-force strength work for an off-season throwing phase.", 75, [
        i("Front Squat",4,"5",180), i("Bench Press",5,"5",180), i("Romanian Deadlift",3,"6",150), i("One-Arm Dumbbell Row",3,"8",90,"Each side"), i("Landmine Rotation",3,"8",60,"Each side")
      ], ["offseason"]),
      lift("Strength", "In-Season Thrower Lift", "V3 classic: lower-volume strength and power to maintain performance in season.", 50, [
        i("Hang Power Clean",4,"3",150,"Fast reps"), i("Front Squat",3,"3",180), i("Bench Press",3,"4",150), i("Single-Arm Cable Row",3,"8",75,"Each side"), i("Pallof Press",2,"10",45,"Each side")
      ], ["inseason"]),
      lift("Hypertrophy", "Upper Hypertrophy", "V3 classic: higher-volume bodybuilding work for chest, back, shoulders, and arms.", 75, [
        i("Incline Dumbbell Press",4,"8–12",90), i("Chest-Supported Row",4,"8–12",90), i("Machine Chest Press",3,"10–15",75), i("Neutral-Grip Lat Pulldown",3,"10–15",75), i("Cable Lateral Raise",4,"12–20",45), i("Rope Pushdown",3,"10–15",45), i("Bayesian Cable Curl",3,"10–15",45)
      ], ["offseason","school"]),
      lift("Hypertrophy", "Chest + Triceps", "V3 classic bodybuilding-style chest and triceps session.", 65, [
        i("Bench Press",4,"6–8",150), i("Incline Dumbbell Press",3,"8–12",90), i("Machine Chest Press",3,"10–15",75), i("Cable Fly",3,"12–15",60), i("Rope Pushdown",4,"10–15",60), i("Overhead Cable Triceps Extension",3,"10–15",60)
      ], ["offseason","school"]),
      lift("Hypertrophy", "Back + Biceps", "V3 classic: back thickness, lat work, preacher pulls, and a full biceps finish.", 70, [
        i("Barbell Row",4,"6–10",120), i("Neutral-Grip Lat Pulldown",4,"8–12",90), i("Chest-Supported T-Bar Row",3,"10–12",90), i("Straight-Arm Pulldown",3,"12–15",60), i("Preacher Pull",3,"10–15",60), i("Preacher Curl",3,"8–12",60), i("Hammer Curl",3,"10–15",60)
      ], ["offseason","school"]),
      lift("Hypertrophy", "Shoulders + Arms", "V3 classic high-volume delts, biceps, and triceps session.", 65, [
        i("Dumbbell Shoulder Press",4,"8–12",90), i("Cable Lateral Raise",4,"12–20",45), i("Reverse Pec Deck",4,"12–20",45), i("EZ-Bar Curl",3,"8–12",60), i("Machine Preacher Curl",3,"10–15",60), i("Skull Crusher",3,"8–12",75), i("Single-Arm Pushdown",3,"12–15",45)
      ], ["offseason","school"]),
      lift("Hypertrophy", "Lower Hypertrophy", "V3 classic quad, hamstring, glute, and calf bodybuilding session.", 65, [
        i("Hack Squat",4,"8–12",120), i("Romanian Deadlift",4,"8–10",120), i("Leg Press",3,"12–15",90), i("Leg Extension",3,"12–20",60), i("Seated Hamstring Curl",3,"10–15",60), i("Seated Calf Raise",4,"10–15",60)
      ], ["offseason","school"]),
      lift("Power", "Olympic Power", "V3 classic Olympic-lift derivatives and explosive jumps.", 65, [
        i("Hang Power Snatch",5,"2–3",150), i("Clean Pull",4,"3",150), i("Push Jerk",4,"3",120), i("Trap Bar Jump",4,"4",90), i("Medicine Ball Overhead Slam",4,"5",60)
      ], ["offseason"]),
      practice("Discus Technique — Entry", "V3 classic rebuilt as a practice tracker: focused entry and rhythm work before full throws.", 55, "Discus", "outdoor", [
        throwBlock("Discus line drill","Discus",4,8,"Establish balance and direction"), throwBlock("Entry drill","Discus",4,8,"Patient sweep and controlled left side"), throwBlock("Wheel drill","Discus",4,8,"Turn around a stable axis"), throwBlock("South African throws","Discus",4,6,"Carry rhythm into the middle"), throwBlock("Non-reverse throws","Discus",4,6,"Stay grounded through delivery")
      ], ["offseason","outdoor"]),
      practice("Discus Technique — Finish", "V3 classic rebuilt as a practice tracker: power position, delivery, and release work.", 60, "Discus", "outdoor", [
        throwBlock("Standing throws","Discus",4,8,"Long arm and tall finish"), throwBlock("Middle-to-finish throws","Discus",4,8,"Turn the right side into the block"), throwBlock("Release drill","Discus",4,8,"Clean release and sector direction"), throwBlock("Non-reverse throws","Discus",4,6,"Stay connected to the ground"), throwBlock("Full throws","Discus",4,6,"One cue only")
      ], ["offseason","outdoor"]),
      practice("Discus Full Throws", "V3 classic rebuilt for attempt-by-attempt tracking from drills into full throws.", 65, "Discus", "outdoor", [
        throwBlock("Standing throws","Discus",3,6,"Find the finish"), throwBlock("South African throws","Discus",3,6,"Smooth acceleration"), throwBlock("Non-reverse full throws","Discus",3,6,"Stable delivery"), throwBlock("Full competition throws","Discus",6,12,"Record best mark and technical cue")
      ], ["offseason","inseason","outdoor"]),
      practice("Shot Put — Rotational", "V3 classic rebuilt as a practice tracker from the power position to complete rotational throws.", 65, "Shot Put", "outdoor", [
        throwBlock("Standing power throws","Shot Put",4,8,"Block hard and finish tall"), throwBlock("Half-turn throws","Shot Put",4,8,"Sweep into the middle"), throwBlock("South African throws","Shot Put",4,6,"Connect lower and upper body"), throwBlock("Rotational drill throws","Shot Put",4,6,"Stay balanced through the center"), throwBlock("Full rotational throws","Shot Put",5,8,"Record best mark")
      ], ["offseason","inseason","outdoor"]),
      lift("Power", "Throws Med-Ball Power", "V3 classic rotational, linear, and overhead medicine-ball power session.", 50, [
        i("Kneeling Rotational Medicine Ball Throw",3,"5",60,"Each side"), i("Step-Behind Medicine Ball Throw",4,"4",75,"Each side"), i("Shot-Put Medicine Ball Throw",4,"4",75,"Each side"), i("Overhead Backward Medicine Ball Throw",4,"4",75), i("Underhand Forward Medicine Ball Throw",4,"4",75)
      ], ["offseason","work"]),
      lift("Plyometrics", "Plyometrics — Lower Power", "V3 classic low-rep, high-quality jumps for force and projection.", 45, [
        i("Box Jump",5,"3",90,"Stick every landing"), i("Broad Jump",4,"3",90,"Full reset"), i("Lateral Bound",3,"5",60,"Each side"), i("Split Squat Jump",3,"5",60,"Each leg"), i("10-Yard Sprint",5,"1",90)
      ], ["offseason"]),
      lift("Plyometrics", "Plyometrics — Reactive", "V3 classic fast ground contacts and elastic reactivity.", 40, [
        i("Pogo Jump",3,"20",45), i("Lateral Pogo",3,"15",45,"Each side"), i("Drop Jump",4,"4",75,"Quick contact"), i("Continuous Hurdle Hop",4,"5",90), i("Alternating Bound",3,"20 yd",90)
      ], ["offseason"]),
      lift("Plyometrics", "Plyometrics — Thrower", "V3 classic jumps and upper-body throws selected for rotational athletes.", 50, [
        i("Seated Box Jump",4,"3",90), i("Lateral Box Jump",4,"3",90,"Each side"), i("Skater Jump",3,"5",60,"Each side"), i("Plyometric Push-Up",4,"5",75), i("Medicine Ball Chest Pass",4,"5",60), i("Rotational Medicine Ball Throw",4,"4",75,"Each side")
      ], ["offseason"]),
      lift("Plyometrics", "Sprint + Jumps", "V3 classic short acceleration work paired with horizontal and vertical jumps.", 45, [
        i("Pogo Jump",2,"20",45), i("Box Jump",4,"3",90), i("Broad Jump",4,"3",90), i("10-Yard Sprint",4,"1",90), i("20-Yard Sprint",4,"1",120)
      ], ["offseason"]),
      lift("Core", "Rotational Core", "V3 classic anti-rotation, rotation, and loaded carries for throwers.", 35, [
        i("Pallof Press",3,"10",45,"Each side"), i("Cable Chop",3,"8",60,"Each side"), i("Landmine Rotation",3,"8",60,"Each side"), i("Copenhagen Plank",3,"20–30 sec",45,"Each side"), i("Suitcase Carry",3,"30 yd",60,"Each side")
      ], ["all"])
    ];
  }

  function builtInTemplates(exercises) {
    return [...createLiftTemplates(exercises), ...createThrowTemplates(), ...createLegacyV3Templates(exercises)];
  }

  function defaultCustomWeek() {
    return [
      { templateName: "Off-Season Discus Power", activity: "Throws + power", workHours: 0, classHours: 0, defaultMinutes: 75 },
      { templateName: "Power Upper Contrast", activity: "Upper lift + power", workHours: 9.5, classHours: 0, defaultMinutes: 75 },
      { templateName: "Recovery + Mobility", activity: "Mobility / recovery", workHours: 9.5, classHours: 0, defaultMinutes: 25 },
      { templateName: "Recovery + Mobility", activity: "Recovery", workHours: 9.5, classHours: 0, defaultMinutes: 20 },
      { templateName: "Power Lower Contrast", activity: "Lower lift + power", workHours: 9.5, classHours: 0, defaultMinutes: 70 },
      { templateName: "Work-Week Discus Short", activity: "Throws technique + speed", workHours: 9.5, classHours: 0, defaultMinutes: 40 },
      { templateName: "Recovery + Mobility", activity: "Optional mobility / easy conditioning", workHours: 0, classHours: 0, defaultMinutes: 25 }
    ];
  }

  function normalizeCustomWeek(value) {
    const defaults = defaultCustomWeek();
    return defaults.map((fallback, index) => ({ ...fallback, ...(Array.isArray(value) ? value[index] : {}) }));
  }

  function defaultSettings() {
    return {
      unit: "lb", theme: "system", defaultRestSeconds: 120, autoStartRest: true, autoShowWarmup: true,
      difficultyTracking: true, autoWeightSuggestions: true, trainingMode: "work", venueMode: "outdoor",
      customScheduleEnabled: false, customWeek: defaultCustomWeek()
    };
  }

  function initialState() {
    const exercises = buildExerciseLibrary();
    return {
      schemaVersion: SCHEMA_VERSION, createdAt: new Date().toISOString(), settings: defaultSettings(), exercises,
      templates: builtInTemplates(exercises), workouts: [], draft: null, readinessLogs: [], goals: [], planOverrides: {}, strengthMaxes: {}
    };
  }

  function difficultyFromRpe(rpe) {
    const value = number(rpe);
    if (!value) return "";
    if (value <= 6) return "easy";
    if (value <= 7.5) return "medium";
    if (value <= 9) return "heavy";
    if (value < 10) return "struggle";
    return "fail";
  }

  function normalizeSet(set = {}) {
    return { id: set.id || uid(), type: set.type || "working", weight: set.weight ?? "", reps: set.reps ?? "", targetReps: set.targetReps ?? "", difficulty: set.difficulty || difficultyFromRpe(set.rpe), rpe: set.rpe ?? "", done: Boolean(set.done) };
  }

  function normalizeSessionPrep(workout = {}) {
    const legacySession = workout.trainingStartedAt === undefined;
    const trainingStartedAt = legacySession ? (workout.startedAt || "") : (workout.trainingStartedAt || "");
    return {
      trainingStartedAt,
      prepStatus: workout.prepStatus || (trainingStartedAt ? "skipped" : "pending"),
      recommendedWarmupId: workout.recommendedWarmupId || "",
      warmupProgramId: workout.warmupProgramId || "",
      warmupCompletedAt: workout.warmupCompletedAt || "",
      cooldownProgramId: workout.cooldownProgramId || "",
      cooldownCompletedAt: workout.cooldownCompletedAt || ""
    };
  }

  function normalizeWorkout(workout) {
    const sessionType = workout.sessionType || (Array.isArray(workout.blocks) ? "throws" : "lift");
    const prep = normalizeSessionPrep(workout);
    if (sessionType === "throws") {
      return {
        ...workout, ...prep, sessionType: "throws", id: workout.id || uid(), blocks: (workout.blocks || []).map(block => ({
          ...block, id: block.id || uid(), targetMin: number(block.targetMin) || 4, targetMax: number(block.targetMax) || 8,
          attempts: (block.attempts || []).map(attempt => ({ id: attempt.id || uid(), mark: attempt.mark ?? "", result: attempt.result || "clean", quality: attempt.quality || "", note: attempt.note || "", done: Boolean(attempt.done) }))
        }))
      };
    }
    return {
      ...workout, ...prep, sessionType: "lift", id: workout.id || uid(), exercises: (workout.exercises || []).map(exercise => {
        const substitutes = normalizeSubstituteOptions(exercise);
        return { ...exercise, ...substitutes, id: exercise.id || uid(), sets: (exercise.sets || []).map(normalizeSet) };
      })
    };
  }

  function normalizeStrengthMaxes(value) {
    if (!value || typeof value !== "object" || Array.isArray(value)) return {};
    return Object.fromEntries(Object.entries(value).flatMap(([key, entry]) => {
      const normalized = typeof entry === "number" ? { value: entry, unit: "lb" } : entry;
      const maxValue = number(normalized?.value);
      if (!key || maxValue <= 0) return [];
      return [[key, { value: maxValue, unit: normalized.unit === "kg" ? "kg" : "lb", exerciseName: normalized.exerciseName || "", updatedAt: normalized.updatedAt || "" }]];
    }));
  }

  function normalizeState(raw = {}) {
    const base = initialState();
    const existingExercises = Array.isArray(raw.exercises) ? raw.exercises.map(item => ({ ...item })) : [];
    const mergedExercises = existingExercises.length ? existingExercises : [];
    base.exercises.forEach(exercise => { if (!findExerciseByNameIn(mergedExercises, exercise.name)) mergedExercises.push(exercise); });
    const defaults = builtInTemplates(mergedExercises);
    const legacyThrowTemplateNames = new Set([
      "discus technique — entry",
      "discus technique — finish",
      "discus full throws",
      "shot put — rotational"
    ]);
    const rawSchemaVersion = Number(raw.schemaVersion || 0);
    const existingTemplates = (Array.isArray(raw.templates) ? raw.templates : [])
      .map(template => ({ ...template, sessionType: template.sessionType || "lift" }))
      .filter(template => !(rawSchemaVersion < 4 && legacyThrowTemplateNames.has(String(template.name || "").toLowerCase())))
      .filter(template => !(rawSchemaVersion < 7 && template.builtIn));
    defaults.forEach(template => {
      if (!existingTemplates.some(item => String(item.name || "").toLowerCase() === template.name.toLowerCase())) existingTemplates.push(template);
    });
    const settings = { ...base.settings, ...(raw.settings || {}) };
    settings.customScheduleEnabled = Boolean(raw.settings?.customScheduleEnabled);
    settings.customWeek = normalizeCustomWeek(raw.settings?.customWeek);
    if (raw.settings?.showRpe === false) settings.difficultyTracking = false;
    return {
      ...base, ...raw, schemaVersion: SCHEMA_VERSION, settings, exercises: mergedExercises, templates: existingTemplates,
      workouts: Array.isArray(raw.workouts) ? raw.workouts.map(normalizeWorkout) : [],
      draft: raw.draft ? normalizeWorkout(raw.draft) : null,
      readinessLogs: Array.isArray(raw.readinessLogs) ? raw.readinessLogs : [], goals: Array.isArray(raw.goals) ? raw.goals : [],
      planOverrides: raw.planOverrides && typeof raw.planOverrides === "object" ? raw.planOverrides : {},
      strengthMaxes: normalizeStrengthMaxes(raw.strengthMaxes)
    };
  }

  function migrateV1(old) {
    const base = initialState();
    base.workouts = (old.workouts || []).map(workout => normalizeWorkout({
      id: workout.id || uid(), sessionType: "lift", name: workout.name || "Workout", date: workout.date || localDate(), startTime: workout.time || "",
      startedAt: workout.finishedAt || new Date().toISOString(), finishedAt: workout.finishedAt || new Date().toISOString(), durationSec: 0,
      bodyWeight: workout.bodyWeight || "", sleep: workout.sleep || "", energy: workout.energy || "", soreness: "", notes: workout.notes || "",
      exercises: (workout.exercises || []).map(entry => {
        let exercise = findExerciseByNameIn(base.exercises, entry.name);
        if (!exercise) { exercise = { id: uid(), name: entry.name || "Exercise", category: "Custom", equipment: "Other", custom: true }; base.exercises.push(exercise); }
        return { id: entry.id || uid(), exerciseId: exercise.id, name: exercise.name, category: exercise.category, notes: entry.notes || "", restSeconds: 120,
          sets: (entry.sets || []).map(set => ({ id: uid(), type: "working", weight: set.weight || "", reps: set.reps || "", targetReps: "", difficulty: difficultyFromRpe(set.rpe), done: set.done !== false })) };
      })
    }));
    return base;
  }

  let migrationOccurred = false;
  function loadState() {
    try {
      const raw = localStorage.getItem(APP_KEY);
      if (raw) {
        const parsed = JSON.parse(raw), normalized = normalizeState(parsed);
        if (number(parsed.schemaVersion) !== SCHEMA_VERSION) { migrationOccurred = true; localStorage.setItem(APP_KEY, JSON.stringify(normalized)); }
        return normalized;
      }
      const oldRaw = localStorage.getItem(OLD_APP_KEY);
      if (oldRaw) {
        migrationOccurred = true;
        const migrated = normalizeState(migrateV1(JSON.parse(oldRaw)));
        localStorage.setItem(APP_KEY, JSON.stringify(migrated));
        return migrated;
      }
    } catch (error) { console.error("Could not load LiftLog data", error); }
    return initialState();
  }

  let state = loadState();
  const runtime = {
    view: "home", workout: null, workoutTick: null, templateDraft: null,
    exercisePickerMode: "workout", exercisePickerQuery: "", exercisePickerCategory: "All", planSearchQuery: "", planCategory: "All",
    recommendedTemplateId: null, lastCompletedSession: null,
    loadCalculator: { exerciseId: "", max: "", reps: 5 },
    timer: { duration: state.settings.defaultRestSeconds, remaining: state.settings.defaultRestSeconds, running: false, endAt: 0, interval: null },
    prep: { kind: "warmup", programId: "", stepIndex: 0, duration: 0, remaining: 0, running: false, endAt: 0, interval: null, completed: false, sessionLinked: false, linkedSessionId: "" }
  };
  let saveTimer = null;

  function saveState(immediate = false) {
    const commit = () => {
      try { localStorage.setItem(APP_KEY, JSON.stringify(state)); }
      catch (error) { console.error(error); toast("Storage is full. Export a backup before continuing.", "danger", 5000); }
    };
    clearTimeout(saveTimer);
    if (immediate) commit(); else saveTimer = setTimeout(commit, 180);
  }

  function unitLabel() { return state.settings.unit === "kg" ? "kg" : "lb"; }

  function toast(message, type = "", duration = 2600) {
    const region = $("#toastRegion");
    const item = document.createElement("div");
    item.className = `toast ${type}`.trim(); item.textContent = message; region.appendChild(item);
    setTimeout(() => { item.classList.add("leaving"); setTimeout(() => item.remove(), 180); }, duration);
  }

  function openModal(eyebrow, title, html) {
    $("#modalEyebrow").textContent = eyebrow || "";
    $("#modalTitle").textContent = title || "";
    $("#modalContent").innerHTML = html;
    $("#modalBackdrop").hidden = false;
    document.body.classList.add("modal-open");
  }
  function closeModal() { $("#modalBackdrop").hidden = true; document.body.classList.remove("modal-open"); }
  function openConfirmModal(title, text, callback, confirmLabel = "Confirm") {
    window.__liftlogConfirm = callback;
    openModal("PLEASE CONFIRM", title, `<p>${escapeHtml(text)}</p><div class="modal-actions"><button class="button danger-ghost" data-action="confirm-modal">${escapeHtml(confirmLabel)}</button><button class="button secondary" data-action="close-modal">Cancel</button></div>`);
  }

  function applyTheme() {
    const theme = state.settings.theme || "system";
    const resolved = theme === "system" ? (matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark") : theme;
    document.documentElement.dataset.theme = resolved;
    const themeColor = resolved === "bears" ? "#07101f" : resolved === "valpo" ? "#331a00" : resolved === "light" ? "#edf2f8" : "#070b12";
    $("meta[name='theme-color']")?.setAttribute("content", themeColor);
  }

  function sessionTypeOf(session) { return session?.sessionType === "throws" ? "throws" : "lift"; }
  function workoutSets(workout, onlyCompleted = false) {
    if (sessionTypeOf(workout) !== "lift") return [];
    return (workout.exercises || []).flatMap(exercise => (exercise.sets || []).filter(set => !onlyCompleted || set.done));
  }
  function workoutVolume(workout) { return workoutSets(workout, true).reduce((sum, set) => sum + number(set.weight) * number(set.reps), 0); }
  function workoutCompletedSets(workout) { return workoutSets(workout, true).filter(hasLoggedReps).length; }
  function practiceAttempts(practice, onlyCompleted = false) {
    if (sessionTypeOf(practice) !== "throws") return [];
    return (practice.blocks || []).flatMap(block => (block.attempts || []).filter(attempt => !onlyCompleted || attempt.done));
  }
  function completedThrows(practice) { return practiceAttempts(practice, true).length; }
  function dateDaysAgo(days) { const date = new Date(); date.setHours(0, 0, 0, 0); date.setDate(date.getDate() - days); return date; }
  function isOnOrAfter(dateValue, boundary) { return parseLocalDate(dateValue).getTime() >= boundary.getTime(); }

  function switchView(view) {
    runtime.view = view;
    const titles = { home: "Dashboard", coach: "Adaptive Coach", train: runtime.workout?.sessionType === "throws" ? "Throws Practice" : "Workout", plans: "Plans", history: "History", progress: "Progress" };
    $$(".view").forEach(section => section.classList.toggle("active", section.dataset.view === view));
    $$(".nav-item").forEach(button => button.classList.toggle("active", button.dataset.nav === view));
    $("#headerTitle").textContent = titles[view] || "LiftLog";
    $("#headerEyebrow").textContent = view === "train" && runtime.workout ? "SESSION IN PROGRESS" : `LIFTLOG V${APP_VERSION}`;
    window.scrollTo({ top: 0, behavior: "auto" });
    if (view === "home") renderHome();
    if (view === "coach") renderCoach();
    if (view === "train") renderTrain();
    if (view === "plans") renderTemplates();
    if (view === "history") renderHistory();
    if (view === "progress") { renderProgress(); setTimeout(() => { renderProgressChart(); renderBodyWeightChart(); }, 30); }
    $("#mainContent").focus({ preventScroll: true });
  }

  function emptyBlock(title, text) { return `<div class="empty-state"><div class="empty-icon">○</div><h3>${escapeHtml(title)}</h3><p>${escapeHtml(text)}</p></div>`; }

  function latestReadiness() {
    return state.readinessLogs.find(log => log.date === localDate()) || state.readinessLogs[0] || null;
  }

  function readinessBand(score) {
    if (score >= 82) return { label: "Ready", className: "good", message: "You are set up for a full-quality session." };
    if (score >= 65) return { label: "Solid", className: "solid", message: "Train as planned, but keep the last hard effort optional." };
    if (score >= 48) return { label: "Limited", className: "warning", message: "Use a shorter plan and avoid grinding or failed reps." };
    return { label: "Recovery", className: "danger", message: "Choose technique, mobility, or a very short maintenance session." };
  }

  function academicLoadValue(input = {}) {
    input = input || {};
    return number(input.homeworkHours) + number(input.classesDue) * 0.75 + number(input.deadlines) * 1.75;
  }

  function computeReadiness(input) {
    let score = 65;
    const sleep = number(input.sleep);
    if (sleep >= 8.5) score += 16; else if (sleep >= 7.5) score += 11; else if (sleep >= 6.5) score += 4; else if (sleep >= 5.5) score -= 8; else if (sleep > 0) score -= 20; else score -= 5;
    score += ({ 1: -16, 2: -8, 3: 0, 4: 7, 5: 11 })[number(input.energy)] || 0;
    score += ({ 1: 4, 2: 1, 3: -5, 4: -11, 5: -17 })[number(input.soreness)] || 0;
    score += ({ 1: 4, 2: 1, 3: -5, 4: -11, 5: -16 })[number(input.stress)] || 0;

    const work = number(input.workHours);
    if (work > 10) score -= 14; else if (work > 8) score -= 8; else if (work > 6) score -= 3; else if (work <= 3) score += 3;
    const classes = number(input.classHours);
    if (classes > 7) score -= 8; else if (classes > 5) score -= 5; else if (classes > 3) score -= 2;
    const homework = number(input.homeworkHours);
    if (homework > 6) score -= 16; else if (homework > 4) score -= 11; else if (homework > 2) score -= 6; else if (homework > 0) score -= 2;
    const classesDue = number(input.classesDue);
    if (classesDue >= 4) score -= 6; else if (classesDue >= 2) score -= 3;
    score -= Math.min(15, number(input.deadlines) * 6);

    const desserts = number(input.priorNightDesserts ?? input.desserts);
    if (desserts > 2) score -= Math.min(6, (desserts - 2) * 2);
    score -= Math.min(30, number(input.priorNightAlcohol ?? input.alcohol) * 10);
    return clamp(Math.round(score), 0, 100);
  }

  function modeDescription(mode = state.settings.trainingMode) {
    return {
      offseason: ["Off-season", "Build strength, muscle, power, and technical volume. The schedule includes more total work and longer throws practices."],
      inseason: ["In-season", "Keep intensity, reduce volume, protect throwing quality, and arrive fresh for meets."],
      work: ["Work / construction", "Your current four-day rhythm is Monday upper strength + power, Thursday lower strength + power, Friday short throws, and Sunday longer throws/power. Tuesday, Wednesday, and Saturday protect recovery from physical work."],
      school: ["School semester", "Use the weekly schedule builder to place lifting, throws, conditioning, and mobility around class blocks. Daily homework and deadline inputs can shorten the plan automatically."],
      exam: ["Exam / deadline week", "Use 20–30 minute maintenance sessions, one short throws touch, and more recovery so a busy academic week does not become all-or-nothing training."]
    }[mode] || ["Custom", "Choose the mode that best matches your current schedule."];
  }

  function customWeeklyProgram() {
    return normalizeCustomWeek(state.settings.customWeek).map(entry => {
      if (entry.templateName === "__rest__") return ["Rest day", entry.activity || "Rest", 0, { ...entry }];
      const template = findTemplateByName(entry.templateName);
      const activity = entry.activity || (template?.sessionType === "throws" ? "Throws" : template?.category || "Training");
      return [entry.templateName, activity, number(entry.defaultMinutes) || number(template?.duration) || 45, { ...entry }];
    });
  }

  function weeklyProgram(mode = state.settings.trainingMode, venue = state.settings.venueMode) {
    if (state.settings.customScheduleEnabled) return customWeeklyProgram();
    const throwTech = venue === "indoor" ? "Indoor Weight Throw Technique" : "Off-Season Discus Technique";
    const throwQuality = venue === "indoor" ? "Indoor Weight Throw Quality" : "In-Season Discus Quality";
    const workThrows = venue === "indoor" ? "Indoor Weight Throw Technique" : "Work-Week Discus Short";
    const sundayThrows = venue === "indoor" ? "Indoor Weight Throw Technique" : "Off-Season Discus Power";
    const workMeta = day => ({ workHours: [1,2,3,4,5].includes(day) ? 9.5 : 0, classHours: 0 });
    const programs = {
      work: [
        [sundayThrows, "Throws + power", 70, workMeta(0)], ["Power Upper Contrast", "Upper strength + power", 75, workMeta(1)], ["Recovery + Mobility", "Mobility / recovery", 25, workMeta(2)],
        ["Recovery + Mobility", "Recovery", 20, workMeta(3)], ["Power Lower Contrast", "Lower strength + power", 70, workMeta(4)], [workThrows, "Throws technique", 40, workMeta(5)],
        ["Recovery + Mobility", "Optional mobility / easy conditioning", 25, workMeta(6)]
      ],
      offseason: [
        ["Recovery + Mobility", "Recovery", 30], [throwTech, "Throws technique", 70], ["Power Lower Contrast", "Lower strength + power", 70],
        ["Power Upper Contrast", "Upper strength + power", 75], ["Thrower Plyometrics", "Power", 45], ["Thrower Power Lift", "Lift", 70],
        [venue === "indoor" ? "Indoor Weight Throw Technique" : "Off-Season Discus Power", "Throws", 65]
      ],
      inseason: [
        ["Recovery + Mobility", "Recovery", 30], ["In-Season Maintenance Lift", "Lift", 50], [throwQuality, "Throws technique", 45],
        ["Recovery + Mobility", "Recovery", 25], ["Thrower Plyometrics", "Short power primer", 30], [throwQuality, "Pre-meet throws", 35],
        ["Recovery + Mobility", "Meet / recovery", 25]
      ],
      school: [
        [venue === "indoor" ? "Indoor Weight Throw Technique" : "Off-Season Discus Power", "Throws + power", 60, { classHours: 0 }], ["Power Upper Contrast", "Upper strength + power", 70, { classHours: 3 }],
        ["Recovery + Mobility", "Mobility / classes", 25, { classHours: 5 }], [throwTech, "Throws technique", 45, { classHours: 4 }], ["Power Lower Contrast", "Lower strength + power", 65, { classHours: 3 }],
        ["Conditioning + Mobility 30", "Conditioning / mobility", 30, { classHours: 4 }], ["Thrower Power Lift", "Power lift", 65, { classHours: 0 }]
      ],
      exam: [
        ["Recovery + Mobility", "Plan + recover", 25], ["Exam Week 30-Minute Lift", "Lift", 30], ["Recovery + Mobility", "Study / recovery", 20],
        [venue === "indoor" ? "Indoor Weight Throw Quality" : "Exam Week Throws 25", "Throws", 25], ["Recovery + Mobility", "Study / recovery", 20], ["Condensed Strength 20", "Lift", 20],
        ["Recovery + Mobility", "Optional recovery", 25]
      ]
    };
    return programs[mode] || programs.work;
  }

  function findTemplateByName(name) { return state.templates.find(template => template.name === name); }

  function recentMissedCarryover() {
    const yesterday = new Date(); yesterday.setDate(yesterday.getDate() - 1);
    const entry = state.planOverrides[localDate(yesterday)];
    return entry?.status === "missed" ? entry : null;
  }

  function todayRecommendation() {
    const checkin = latestReadiness();
    const score = checkin?.score ?? 65;
    const day = new Date().getDay();
    const base = weeklyProgram()[day];
    const scheduledMinutes = number(base?.[3]?.defaultMinutes) || number(base?.[2]) || 45;
    const time = number(checkin?.timeAvailable) || scheduledMinutes;
    let templateName = base[0], reason = `${base[1]} scheduled for ${dayNames[day]}.`, adjusted = false;
    const activityText = String(base[1] || "").toLowerCase();
    const isThrowsDay = activityText.includes("throw");
    const isRecoveryDay = activityText.includes("recovery") || activityText.includes("mobility");
    const isConditioningDay = activityText.includes("conditioning");
    const isRestDay = templateName === "__rest__" || activityText.includes("rest day");
    const override = state.planOverrides[localDate()];
    const carry = recentMissedCarryover();
    const academicLoad = academicLoadValue(checkin);

    if (isRestDay) { templateName = "__rest__"; reason = "This is a planned rest day. Easy walking or a few minutes of mobility is optional."; }
    else if (override?.status === "homework") { templateName = isThrowsDay ? (state.settings.venueMode === "indoor" ? "Indoor Weight Throw Quality" : "Exam Week Throws 25") : (isRecoveryDay || isConditioningDay ? "Recovery + Mobility" : "Condensed Strength 20"); reason = "Heavy-homework mode selected: the session has been compressed."; adjusted = true; }
    else if (override?.status === "missed") { templateName = "Recovery + Mobility"; reason = "Today was marked missed. The plan will carry forward without stacking two hard sessions together."; adjusted = true; }
    else if (score < 48) { templateName = isThrowsDay ? "Throws Recovery Technique" : "Recovery + Mobility"; reason = "Readiness is low, so volume and intensity were reduced."; adjusted = true; }
    else if (academicLoad >= 6 && time <= 45) { templateName = isThrowsDay ? (state.settings.venueMode === "indoor" ? "Indoor Weight Throw Quality" : "Exam Week Throws 25") : (isRecoveryDay || isConditioningDay ? "Recovery + Mobility" : "Condensed Strength 20"); reason = "Homework and deadline load are high, so the plan was shortened before training becomes all-or-nothing."; adjusted = true; }
    else if (time <= 25) { templateName = isThrowsDay ? (state.settings.venueMode === "indoor" ? "Indoor Weight Throw Quality" : "Exam Week Throws 25") : (isRecoveryDay || isConditioningDay ? "Recovery + Mobility" : "Condensed Strength 20"); reason = `The plan was condensed to fit about ${time} minutes.`; adjusted = true; }
    else if (carry && activityText.includes("recovery")) { templateName = carry.planName?.includes("Throw") || carry.planType?.includes("Throw") ? (state.settings.venueMode === "indoor" ? "Indoor Weight Throw Quality" : "Work-Week Discus Short") : "Construction Week Full Body"; reason = `Carrying forward yesterday’s missed ${carry.planType || "session"} in a condensed form.`; adjusted = true; }

    const template = templateName === "__rest__" ? null : findTemplateByName(templateName);
    return { template, reason, score, time, adjusted, base, academicLoad };
  }

  function nutritionPlanHtml() {
    const mode = state.settings.trainingMode;
    const rec = todayRecommendation();
    const plans = {
      work: [
        ["Before work", "Carbohydrate + protein breakfast: oatmeal and eggs, cereal and yogurt, or a breakfast sandwich with fruit."],
        ["Job-site cooler", "A real lunch plus easy snacks: turkey sandwiches, yogurt, fruit, pretzels, cheese, or a beef stick. Bring enough water for the full shift."],
        ["Pre-training", "Use a quick carbohydrate snack 30–90 minutes before training, especially after a long shift."],
        ["After training", "Eat a normal dinner with protein, a carbohydrate source, vegetables or fruit, and fluids."]
      ],
      offseason: [
        ["Daily base", "Three balanced meals and one or two snacks. Include a protein source and carbohydrate source at each main meal."],
        ["Before training", "Choose familiar, easy-to-digest carbohydrates and some protein."],
        ["After training", "Have a full meal within a reasonable window; consistency matters more than a perfect shake."],
        ["Dessert", "Dessert can fit. Track it to notice patterns, not to punish yourself or compensate with extra exercise."]
      ],
      inseason: [
        ["Meet-week base", "Keep meals familiar and regular. Do not suddenly cut food or experiment with extreme diets."],
        ["Carbohydrates", "Keep carbohydrates around practices and meets so speed and power stay available."],
        ["Hydration", "Drink steadily through the day and include normal salty foods when sweating heavily."],
        ["After competition", "Refuel with a full meal containing protein, carbohydrates, fluids, and produce."]
      ],
      school: [
        ["Class-day base", "Use repeatable breakfasts and packable lunches so class blocks do not force you to skip meals."],
        ["Before training", "Keep a simple carbohydrate and protein snack available for the gap between class and training."],
        ["Homework nights", "Choose a normal dinner and prepare tomorrow’s food before a long study block begins."],
        ["Busy-week goal", "Protect regular meals, hydration, and sleep before worrying about perfect food choices."]
      ],
      exam: [
        ["Make it automatic", "Use simple repeatable meals: sandwiches, microwave rice, rotisserie chicken, yogurt, fruit, cereal, frozen vegetables, or leftovers."],
        ["Study snacks", "Keep filling options nearby so studying does not turn into skipping meals."],
        ["Caffeine", "Avoid using caffeine to replace sleep or meals."],
        ["Training days", "Eat before the short session and return to studying instead of adding extra work to make up for lost time."]
      ]
    };
    return `<div class="fuel-grid">${(plans[mode] || plans.work).map(([title, text]) => `<div class="fuel-item"><strong>${escapeHtml(title)}</strong><p>${escapeHtml(text)}</p></div>`).join("")}</div><div class="safety-note"><strong>Today:</strong> ${escapeHtml(rec.template?.sessionType === "throws" ? "Fuel for speed and concentration; do not start practice underfed." : "Fuel enough to complete the planned work without chasing exhaustion.")}</div>`;
  }

  function renderCoach() {
    const log = latestReadiness();
    const todayBase = weeklyProgram()[new Date().getDay()] || [];
    const todayMeta = todayBase[3] || {};
    if (log?.date === localDate()) {
      $("#coachSleepInput").value = log.sleep ?? ""; $("#coachEnergyInput").value = log.energy || 3; $("#coachSorenessInput").value = log.soreness || 2;
      $("#coachStressInput").value = log.stress || 2; $("#coachWorkInput").value = log.workHours ?? ""; $("#coachClassInput").value = log.classHours ?? "";
      $("#coachHomeworkHoursInput").value = log.homeworkHours ?? ""; $("#coachClassesDueInput").value = log.classesDue ?? 0; $("#coachDeadlinesInput").value = log.deadlines ?? 0;
      $("#coachTimeInput").value = String(log.timeAvailable || todayMeta.defaultMinutes || todayBase[2] || 45);
      $("#coachDessertInput").value = log.priorNightDesserts ?? log.desserts ?? 0; $("#coachAlcoholInput").value = log.priorNightAlcohol ?? log.alcohol ?? 0;
    } else {
      $("#coachWorkInput").value = todayMeta.workHours ?? ""; $("#coachClassInput").value = todayMeta.classHours ?? "";
      const available = number(todayMeta.defaultMinutes) || number(todayBase[2]) || 45;
      const timeOptions = [20,30,45,60,75,90];
      $("#coachTimeInput").value = String(timeOptions.find(item => item >= available) || 90);
    }
    $("#trainingModeSelect").value = state.settings.trainingMode;
    $("#venueModeSelect").value = state.settings.venueMode;
    $("#customScheduleToggle").checked = Boolean(state.settings.customScheduleEnabled);
    const score = log?.score;
    const band = readinessBand(score ?? 0);
    $("#readinessScoreBadge").className = `score-badge ${score == null ? "" : band.className}`;
    $("#readinessScoreBadge").innerHTML = `<strong>${score == null ? "—" : score}</strong><span>/100</span>`;
    $("#readinessMeterFill").style.width = `${score ?? 0}%`;
    $("#readinessSummary").textContent = score == null ? "Complete a quick check-in and LiftLog will scale today’s plan to your time, recovery, work, classes, and homework." : `${band.label}: ${band.message}`;
    const [modeTitle, modeText] = modeDescription();
    $("#modeDescription").innerHTML = `<strong>${escapeHtml(modeTitle)}</strong><p>${escapeHtml(modeText)}</p>`;
    $("#schedulePlannerSummary").innerHTML = state.settings.customScheduleEnabled
      ? `<strong>Custom schedule active</strong><p>Your day-by-day plans, work hours, class hours, and default training time are controlling the coach.</p>`
      : `<strong>Mode schedule active</strong><p>Turn on your custom week when your class schedule arrives. You can place lifts, throws, conditioning, mobility, or rest on any day.</p>`;
    const rec = todayRecommendation();
    runtime.recommendedTemplateId = rec.template?.id || null;
    $("#todayPlanDuration").textContent = rec.template ? `${Math.min(number(rec.template.duration) || rec.base[2], rec.time || 99)} min` : "Rest";
    $("#todayPlanContent").innerHTML = rec.template ? `<div class="plan-highlight"><div><span class="pill">${escapeHtml(rec.template.sessionType === "throws" ? "Throws practice" : rec.template.category || "Lift")}</span>${rec.adjusted ? `<span class="pill">Adjusted</span>` : ""}<h3>${escapeHtml(rec.template.name)}</h3><p>${escapeHtml(rec.reason)}</p><p class="muted small">${escapeHtml(rec.template.description || "")}</p></div></div>` : emptyBlock("Planned rest day", rec.reason);
    const startButton = $('[data-action="start-recommended"]'); if (startButton) startButton.disabled = !rec.template;
    const program = weeklyProgram();
    $("#weeklyPlanList").innerHTML = program.map((entry, index) => {
      const date = new Date(); date.setDate(date.getDate() + (index - date.getDay()));
      const key = localDate(date); const override = state.planOverrides[key]; const meta = entry[3] || {};
      const loadBits = [];
      if (number(meta.workHours)) loadBits.push(`${number(meta.workHours)}h work`);
      if (number(meta.classHours)) loadBits.push(`${number(meta.classHours)}h class`);
      const scheduleBits = [`${escapeHtml(entry[1])}`, entry[2] ? `about ${entry[2]} min` : "rest", ...loadBits.map(escapeHtml)];
      return `<div class="week-row ${index === new Date().getDay() ? "today" : ""}"><div class="week-day"><strong>${dayNames[index].slice(0,3)}</strong><small>${formatCompactDate(key)}</small></div><div class="grow"><strong>${escapeHtml(entry[0] === "__rest__" ? "Rest day" : entry[0])}</strong><div class="list-meta">${scheduleBits.join(" · ")}${override ? ` · ${escapeHtml(override.status)}` : ""}</div></div></div>`;
    }).join("");
    $("#nutritionPlan").innerHTML = nutritionPlanHtml();
    renderGoals();
  }

  function saveReadiness() {
    const input = {
      id: uid(), date: localDate(), priorNightDate: previousLocalDate(), createdAt: new Date().toISOString(), sleep: $("#coachSleepInput").value,
      energy: $("#coachEnergyInput").value, soreness: $("#coachSorenessInput").value, stress: $("#coachStressInput").value,
      workHours: $("#coachWorkInput").value, classHours: $("#coachClassInput").value, homeworkHours: $("#coachHomeworkHoursInput").value,
      classesDue: $("#coachClassesDueInput").value, deadlines: $("#coachDeadlinesInput").value, timeAvailable: $("#coachTimeInput").value,
      priorNightDesserts: $("#coachDessertInput").value, priorNightAlcohol: $("#coachAlcoholInput").value
    };
    input.desserts = input.priorNightDesserts; input.alcohol = input.priorNightAlcohol;
    input.score = computeReadiness(input);
    state.readinessLogs = state.readinessLogs.filter(log => log.date !== input.date);
    state.readinessLogs.unshift(input); saveState(true); renderCoach(); renderHome(); toast(`Readiness: ${input.score}/100`, "good");
  }

  function setTrainingMode() {
    state.settings.trainingMode = $("#trainingModeSelect").value;
    state.settings.venueMode = $("#venueModeSelect").value;
    saveState(true); renderCoach(); renderTemplates();
  }

  function toggleCustomSchedule() {
    state.settings.customScheduleEnabled = $("#customScheduleToggle").checked;
    saveState(true); renderCoach(); renderTemplates();
  }

  function scheduleTemplateOptions(selected) {
    const sorted = [...state.templates].sort((a, b) => (a.category || "").localeCompare(b.category || "") || a.name.localeCompare(b.name));
    return `<option value="__rest__" ${selected === "__rest__" ? "selected" : ""}>Rest day</option>${sorted.map(template => `<option value="${escapeHtml(template.name)}" ${selected === template.name ? "selected" : ""}>${escapeHtml(template.category || "Training")} — ${escapeHtml(template.name)}</option>`).join("")}`;
  }

  function openScheduleBuilder() {
    const week = normalizeCustomWeek(state.settings.customWeek);
    const rows = week.map((entry, index) => `<div class="schedule-day-card"><div class="schedule-day-title"><strong>${dayNames[index]}</strong><span class="pill">${escapeHtml(entry.activity || "Training")}</span></div><label>Planned session<select data-schedule-day="${index}" data-schedule-field="templateName">${scheduleTemplateOptions(entry.templateName)}</select></label><div class="field-grid three"><label>Work hr<input type="number" inputmode="decimal" min="0" max="16" step="0.5" value="${number(entry.workHours)}" data-schedule-day="${index}" data-schedule-field="workHours"></label><label>Class hr<input type="number" inputmode="decimal" min="0" max="14" step="0.5" value="${number(entry.classHours)}" data-schedule-day="${index}" data-schedule-field="classHours"></label><label>Training min<select data-schedule-day="${index}" data-schedule-field="defaultMinutes">${[0,20,30,45,60,75,90].map(minutes => `<option value="${minutes}" ${number(entry.defaultMinutes) === minutes ? "selected" : ""}>${minutes === 0 ? "None" : minutes}</option>`).join("")}</select></label></div></div>`).join("");
    openModal("WEEKLY SCHEDULE", "Build training around real life", `<p class="muted">Choose the exact plan for each day, then enter your usual work hours, class hours, and realistic training window. The daily check-in can still shorten or replace it.</p><label class="check-line"><input id="scheduleBuilderEnabled" type="checkbox" ${state.settings.customScheduleEnabled ? "checked" : ""}> Use this custom week in the Adaptive Coach</label><div class="schedule-builder-list">${rows}</div><div class="modal-actions"><button class="button primary" data-action="save-week-schedule">Save schedule</button><button class="button secondary" data-action="reset-construction-schedule">Reset to construction week</button><button class="button secondary" data-action="close-modal">Cancel</button></div>`);
  }

  function saveWeekSchedule() {
    const week = normalizeCustomWeek(state.settings.customWeek);
    $$('[data-schedule-day][data-schedule-field]', $("#modalContent")).forEach(input => {
      const day = number(input.dataset.scheduleDay), field = input.dataset.scheduleField;
      week[day][field] = ["workHours", "classHours", "defaultMinutes"].includes(field) ? number(input.value) : input.value;
      if (field === "templateName") {
        const template = findTemplateByName(input.value);
        week[day].activity = input.value === "__rest__" ? "Rest" : (template?.sessionType === "throws" ? "Throws" : template?.category || "Training");
      }
    });
    state.settings.customWeek = week;
    state.settings.customScheduleEnabled = Boolean($("#scheduleBuilderEnabled")?.checked);
    saveState(true); closeModal(); renderCoach(); renderTemplates(); toast("Weekly schedule saved.", "good");
  }

  function resetConstructionSchedule() {
    state.settings.customWeek = defaultCustomWeek();
    state.settings.customScheduleEnabled = true;
    saveState(true); openScheduleBuilder(); toast("Construction schedule restored.", "good");
  }

  function markPlan(status) {
    const rec = todayRecommendation();
    state.planOverrides[localDate()] = { status, planName: rec.template?.name || rec.base[0], planType: rec.base[1], updatedAt: new Date().toISOString() };
    saveState(true); renderCoach(); toast(status === "missed" ? "Marked missed. Tomorrow will adjust without stacking hard sessions." : "Short-time mode applied.");
  }

  function startRecommended() {
    const rec = todayRecommendation();
    if (rec.template) startTemplate(rec.template.id); else switchView("plans");
  }


  function weekStartSunday(date = new Date()) {
    const result = new Date(date); result.setHours(12, 0, 0, 0); result.setDate(result.getDate() - result.getDay()); return result;
  }
  function weekDate(dayIndex) { const date = weekStartSunday(); date.setDate(date.getDate() + dayIndex); return date; }
  function startWeekPlan(dayIndex) {
    const entry = weeklyProgram()[clamp(number(dayIndex), 0, 6)];
    const templateName = entry?.[0];
    if (!templateName || templateName === "__rest__") return toast("That day is planned for recovery. Open Coach to change it.");
    const template = findTemplateByName(templateName);
    if (!template) return toast("That planned session could not be found.", "danger");
    startTemplate(template.id);
  }
  function renderHomeWeekCalendar() {
    const container = $("#homeWeekCalendar"); if (!container) return;
    const program = weeklyProgram(); const todayKey = localDate();
    container.innerHTML = program.map((entry, dayIndex) => {
      const date = weekDate(dayIndex), key = localDate(date), templateName = entry?.[0] || "Rest day", activity = entry?.[1] || "Recovery", duration = number(entry?.[3]?.defaultMinutes) || number(entry?.[2]);
      const completed = state.workouts.some(workout => workout.date === key); const override = state.planOverrides[key]; const isToday = key === todayKey; const rest = templateName === "__rest__" || /rest/i.test(templateName);
      const status = completed ? "Completed" : override?.status === "missed" ? "Missed" : override?.status === "homework" ? "Condensed" : isToday ? "Today" : "Planned";
      return `<article class="week-day-card ${isToday ? "today" : ""} ${completed ? "completed" : ""}">
        <div class="week-day-top"><span>${dayNames[dayIndex].slice(0,3)}</span><strong>${date.getDate()}</strong></div>
        <span class="calendar-status">${escapeHtml(status)}</span>
        <h3>${escapeHtml(rest ? "Recovery" : templateName)}</h3>
        <p>${escapeHtml(activity)}${duration ? ` · ${duration} min` : ""}</p>
        <button class="text-button" data-action="start-week-plan" data-day-index="${dayIndex}" ${rest ? "disabled" : ""}>${completed ? "Repeat" : isToday ? "Start" : "Open"}</button>
      </article>`;
    }).join("");
  }

  function renderHome() {
    const thisWeek = dateDaysAgo(6);
    const weekSessions = state.workouts.filter(workout => isOnOrAfter(workout.date, thisWeek));
    const allSets = state.workouts.reduce((sum, workout) => sum + workoutCompletedSets(workout), 0);
    const allThrows = state.workouts.reduce((sum, workout) => sum + completedThrows(workout), 0);
    $("#homeMetricGrid").innerHTML = [
      [weekSessions.length, "Sessions this week"], [formatNumber(allSets), "Completed lift sets"], [formatNumber(allThrows), "Completed throws"]
    ].map(([value, label]) => `<div class="metric-card"><strong>${value}</strong><span>${escapeHtml(label)}</span></div>`).join("");
    const draftType = state.draft?.sessionType === "throws" ? "practice" : "workout";
    $("#resumeDraftCard").innerHTML = `${latestReadiness() ? readinessHomeCard() : readinessPromptCard()}${state.draft ? `<article class="card" style="border-color:var(--accent);background:var(--accent-soft)"><div class="list-row"><div><p class="eyebrow">SAVED DRAFT</p><h2>${escapeHtml(state.draft.name || "Session in progress")}</h2><p class="muted small">${draftType} · last saved ${new Date(state.draft.updatedAt || state.draft.startedAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}</p></div><button class="button primary" data-action="resume-draft">Resume</button></div></article>` : ""}`;
    const activityDates = new Set(state.workouts.map(workout => workout.date));
    const days = [];
    for (let index = 13; index >= 0; index--) { const date = dateDaysAgo(index); const key = localDate(date); days.push({ key, date, active: activityDates.has(key) }); }
    const activeCount = days.filter(day => day.active).length;
    $("#activitySummary").textContent = `${activeCount} training day${activeCount === 1 ? "" : "s"}`;
    $("#activityStrip").innerHTML = days.map(day => `<div class="activity-day ${day.active ? "active" : ""}" title="${formatDate(day.key)}"><div class="activity-block"></div><small>${day.date.toLocaleDateString(undefined, { weekday: "narrow" })}</small></div>`).join("");
    renderHomeWeekCalendar();
    const recent = state.workouts.slice(0, 4);
    $("#recentWorkouts").innerHTML = recent.length ? recent.map(sessionListItem).join("") : emptyBlock("No sessions yet", "Start a lift or throws practice and it will appear here.");
  }

  function readinessPromptCard() {
    return `<article class="card readiness-home"><div class="list-row"><div><p class="eyebrow">ADAPTIVE COACH</p><h2>How ready are you today?</h2><p class="muted small">Sleep, work, stress, time, and recovery change the plan.</p></div><button class="button primary" data-action="open-coach">Check in</button></div></article>`;
  }
  function readinessHomeCard() {
    const log = latestReadiness(), band = readinessBand(log.score);
    return `<article class="card readiness-home"><div class="list-row"><div><p class="eyebrow">TODAY’S READINESS</p><h2>${log.score}/100 · ${band.label}</h2><p class="muted small">${escapeHtml(todayRecommendation().template?.name || "Open Coach for today’s plan")}</p></div><button class="button primary" data-action="open-coach">Coach</button></div></article>`;
  }

  function sessionListItem(session) {
    if (sessionTypeOf(session) === "throws") {
      return `<div class="list-item"><div class="list-row"><div class="grow"><p class="list-title">${escapeHtml(session.name || "Throws practice")}</p><div class="list-meta">${formatDate(session.date)}${session.startTime ? ` · ${formatTime(session.startTime)}` : ""}</div><div class="pill-row"><span class="pill">${escapeHtml(session.implement || "Throws")}</span><span class="pill">${completedThrows(session)} completed throws</span><span class="pill">${session.blocks?.length || 0} blocks</span></div></div><button class="button secondary compact" data-action="view-workout" data-id="${session.id}">Open</button></div></div>`;
    }
    return `<div class="list-item"><div class="list-row"><div class="grow"><p class="list-title">${escapeHtml(session.name || "Workout")}</p><div class="list-meta">${formatDate(session.date)}${session.startTime ? ` · ${formatTime(session.startTime)}` : ""}</div><div class="pill-row"><span class="pill">${session.exercises?.length || 0} exercises</span><span class="pill">${workoutCompletedSets(session)} sets</span><span class="pill">${formatNumber(workoutVolume(session))} ${unitLabel()}</span></div></div><button class="button secondary compact" data-action="view-workout" data-id="${session.id}">Open</button></div></div>`;
  }

  function createSet(type = "working", targetReps = "") { return { id: uid(), type, weight: "", reps: "", targetReps, difficulty: "", done: false }; }
  function newLift(name = "Workout") {
    const now = new Date(), readiness = latestReadiness();
    return { id: uid(), sessionType: "lift", name, date: localDate(now), startTime: localTime(now), endTime: "", startedAt: now.toISOString(), trainingStartedAt: "", prepStatus: "pending", recommendedWarmupId: "", warmupProgramId: "", warmupCompletedAt: "", cooldownProgramId: "", cooldownCompletedAt: "", updatedAt: now.toISOString(), durationSec: 0,
      bodyWeight: "", sleep: readiness?.sleep || "", energy: readiness?.energy || "", soreness: readiness?.soreness || "", readinessScore: readiness?.score ?? "", notes: "", exercises: [] };
  }
  function newPractice(name = "Throws Practice") {
    const now = new Date(), readiness = latestReadiness();
    return { id: uid(), sessionType: "throws", name, date: localDate(now), startTime: localTime(now), endTime: "", startedAt: now.toISOString(), trainingStartedAt: "", prepStatus: "pending", recommendedWarmupId: "dynamic-throwing", warmupProgramId: "", warmupCompletedAt: "", cooldownProgramId: "", cooldownCompletedAt: "", updatedAt: now.toISOString(), durationSec: 0,
      implement: state.settings.venueMode === "indoor" ? "Weight Throw" : "Discus", venue: state.settings.venueMode, markUnit: "ft", conditions: "", readinessScore: readiness?.score ?? "", notes: "", blocks: [] };
  }
  function exerciseRecord(exercise, prescription = null) {
    const setCount = clamp(number(prescription?.sets) || 1, 1, 20);
    const optionNames = substituteNamesFor(exercise.name, prescription?.pairRole || "", prescription?.substitutes || []);
    const substituteOptions = optionNames.map(name => {
      const match = findExerciseByNameIn(state.exercises, name);
      return { exerciseId: match?.id || "", name, category: match?.category || exercise.category || "Custom", equipment: match?.equipment || "" };
    });
    return { id: uid(), exerciseId: exercise.id, name: exercise.name, originalExerciseName: exercise.name, category: exercise.category, equipment: exercise.equipment || "", notes: prescription?.notes || "", restSeconds: number(prescription?.restSeconds) || state.settings.defaultRestSeconds,
      pairGroup: prescription?.pairGroup || "", pairRole: prescription?.pairRole || "", pairCue: prescription?.pairCue || "", substitutes: parseSubstituteNames(prescription?.substitutes), substituteOptions, substituteIndex: 0,
      sets: Array.from({ length: setCount }, () => createSet("working", prescription?.reps || "")) };
  }
  function attemptRecord() { return { id: uid(), mark: "", result: "clean", quality: "", note: "", done: false }; }
  function practiceBlockRecord(block) {
    const min = clamp(number(block.targetMin) || 4, 1, 20), max = clamp(number(block.targetMax) || 8, min, 24);
    return { id: uid(), name: block.name || "Throw block", implement: block.implement || "Mixed", targetMin: min, targetMax: max, cue: block.cue || "", optional: Boolean(block.optional), attempts: Array.from({ length: min }, attemptRecord) };
  }

  function prepPrograms(kind = "warmup") {
    return PREP_PROGRAMS[kind] || [];
  }

  function findPrepProgram(kind, programId) {
    return prepPrograms(kind).find(program => program.id === programId) || null;
  }

  function prepProgramDuration(program) {
    return (program?.steps || []).reduce((total, step) => total + number(step.duration), 0);
  }

  function sessionExerciseText(session) {
    if (!session) return "";
    const content = session.sessionType === "throws"
      ? (session.blocks || []).map(block => `${block.name || ""} ${block.implement || ""}`).join(" ")
      : (session.exercises || []).map(exercise => `${exercise.name || ""} ${exercise.category || ""}`).join(" ");
    return `${session.name || ""} ${content}`.toLowerCase();
  }

  function recommendWarmup(session = runtime.workout) {
    if (!session) return "dynamic-throwing";
    if (session.sessionType === "throws") return "dynamic-throwing";
    const name = String(session.name || "").toLowerCase();
    const text = sessionExerciseText(session);
    if (/plyometric|plyometrics|jump session|speed session/.test(name)) return "plyometric-primer";
    if (/\bupper\b|bench|chest|back \+ biceps|shoulder/.test(name)) return "upper-weight-room";
    if (/\blower\b|leg day|squat day|deadlift day/.test(name)) return "lower-weight-room";
    if (/full body|conditioning|medicine.ball|throws med.ball/.test(name)) return "dynamic-throwing";
    const upperMatches = text.match(/bench|press|row|pull|curl|tricep|shoulder|chest|lat|dip|push-up/g) || [];
    const lowerMatches = text.match(/squat|deadlift|lunge|leg|hamstring|calf|hip thrust|clean|snatch|jump|bound|step-up/g) || [];
    const plyoMatches = text.match(/box jump|broad jump|depth jump|bound|plyometric|pogo|sprint/g) || [];
    if (plyoMatches.length >= 3 && lowerMatches.length <= plyoMatches.length + 1) return "plyometric-primer";
    if (upperMatches.length > lowerMatches.length) return "upper-weight-room";
    if (lowerMatches.length) return "lower-weight-room";
    return "dynamic-throwing";
  }

  function recommendCooldown(session = runtime.workout || runtime.lastCompletedSession) {
    if (!session) return "full-body-recovery";
    if (session.sessionType === "throws") return "thrower-shoulder-tspine";
    const warmupId = session.recommendedWarmupId || recommendWarmup(session);
    if (warmupId === "upper-weight-room") return "upper-mobility";
    if (warmupId === "lower-weight-room" || warmupId === "plyometric-primer") return "lower-mobility";
    return "full-body-recovery";
  }

  function ensureSessionPrep(session) {
    if (!session) return;
    session.recommendedWarmupId = session.recommendedWarmupId || recommendWarmup(session);
    if (!session.trainingStartedAt && !["completed", "skipped"].includes(session.prepStatus)) session.prepStatus = "pending";
  }

  function sessionClockStart(session) {
    if (!session) return null;
    const value = session.trainingStartedAt || (session.prepStatus === "pending" ? "" : session.startedAt);
    if (!value) return null;
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? null : date;
  }

  function sessionElapsedSeconds(session) {
    const startDate = sessionClockStart(session);
    return startDate ? Math.max(0, (Date.now() - startDate.getTime()) / 1000) : 0;
  }

  function renderSessionPrepBanner() {
    if (!runtime.workout) return;
    ensureSessionPrep(runtime.workout);
    const target = runtime.workout.sessionType === "throws" ? $("#practicePrepBanner") : $("#liftPrepBanner");
    if (!target) return;
    if (runtime.workout.trainingStartedAt) {
      target.innerHTML = "";
      target.hidden = true;
      return;
    }
    const program = findPrepProgram("warmup", runtime.workout.recommendedWarmupId) || prepPrograms("warmup")[0];
    const ready = runtime.workout.prepStatus === "completed";
    target.hidden = false;
    target.innerHTML = `<article class="card session-prep-banner ${ready ? "ready" : "pending"}">
      <div class="session-prep-copy">
        <span class="prep-status-icon">${ready ? "✓" : "⚡"}</span>
        <div>
          <p class="eyebrow">${ready ? "WARM-UP COMPLETE" : "BEFORE THE SESSION"}</p>
          <h2>${ready ? "Ready to begin" : escapeHtml(program?.title || "Choose a warm-up")}</h2>
          <p class="muted small">${ready ? "Start the session clock when you are ready for the first lift or throw." : `Recommended automatically · ${formatDuration(prepProgramDuration(program))}`}</p>
        </div>
      </div>
      <div class="session-prep-actions">
        ${ready
          ? `<button class="button primary" data-action="prep-start-session">Start ${runtime.workout.sessionType === "throws" ? "practice" : "lift"}</button><button class="button secondary" data-action="open-warmup">Review warm-up</button>`
          : `<button class="button primary" data-action="open-warmup">Begin warm-up</button><button class="button secondary" data-action="prep-skip-session">Skip and start</button>`}
      </div>
    </article>`;
  }

  function beginTrainingSession(skipped = false) {
    if (!runtime.workout) return;
    const now = new Date();
    if (!runtime.workout.trainingStartedAt) {
      runtime.workout.trainingStartedAt = now.toISOString();
      runtime.workout.startTime = localTime(now);
    }
    if (skipped) runtime.workout.prepStatus = "skipped";
    else if (runtime.workout.prepStatus !== "completed") runtime.workout.prepStatus = runtime.workout.warmupCompletedAt ? "completed" : "skipped";
    runtime.workout.updatedAt = now.toISOString();
    state.draft = runtime.workout;
    saveState(true);
    startWorkoutClock();
    closePrepDrawer();
    renderTrain();
    toast(`${runtime.workout.sessionType === "throws" ? "Practice" : "Workout"} started.`, "good");
  }

  function beginSession(session) {
    runtime.workout = normalizeWorkout(session);
    ensureSessionPrep(runtime.workout);
    state.draft = runtime.workout;
    saveState(true);
    startWorkoutClock();
    closeModal();
    switchView("train");
    renderTrain();
    if (!runtime.workout.trainingStartedAt && runtime.workout.prepStatus === "pending" && state.settings.autoShowWarmup) {
      setTimeout(() => openRecommendedWarmup(), 80);
    }
  }

  function startBlankWorkout() {
    const start = () => beginSession(newLift("Workout"));
    if (state.draft && !runtime.workout) openConfirmModal("Replace saved draft?", "Starting a new lift will replace the current draft.", start, "Replace draft"); else start();
  }

  function startBlankPractice() {
    const practice = newPractice();
    practice.blocks = [practiceBlockRecord({ name: "Power throws", implement: practice.implement, targetMin: 4, targetMax: 8, cue: "Choose one technical cue" })];
    const start = () => beginSession(practice);
    if (state.draft && !runtime.workout) openConfirmModal("Replace saved draft?", "Starting a new practice will replace the current draft.", start, "Replace draft"); else start();
  }

  function resumeDraft() {
    if (state.draft) beginSession(state.draft);
  }

  function startTemplate(templateId) {
    const template = state.templates.find(item => item.id === templateId); if (!template) return;
    let session;
    if (template.sessionType === "throws") {
      session = newPractice(template.name);
      session.implement = template.implement || session.implement;
      session.venue = template.venue || state.settings.venueMode;
      session.blocks = (template.blocks || []).map(practiceBlockRecord);
    } else {
      session = newLift(template.name);
      session.exercises = (template.exercises || []).map(item => {
        const exercise = state.exercises.find(entry => entry.id === item.exerciseId) || findExerciseByNameIn(state.exercises, item.exerciseName) || { id: uid(), name: item.exerciseName || "Exercise", category: "Custom" };
        return exerciseRecord(exercise, item);
      });
    }
    session.recommendedWarmupId = recommendWarmup(session);
    const start = () => beginSession(session);
    if (state.draft && !runtime.workout) openConfirmModal("Replace saved draft?", "Starting this session will replace your saved draft.", start, "Start session"); else start();
  }

  function startWorkoutClock() {
    clearInterval(runtime.workoutTick);
    runtime.workoutTick = setInterval(() => {
      if (!runtime.workout || runtime.view !== "train") return;
      const target = runtime.workout.sessionType === "throws" ? $("#practiceDurationDisplay") : $("#workoutDurationDisplay");
      if (target) target.value = formatDuration(sessionElapsedSeconds(runtime.workout));
    }, 1000);
  }

  function autosaveSession() {
    if (!runtime.workout) return;
    runtime.workout.updatedAt = new Date().toISOString();
    state.draft = runtime.workout;
    saveState();
    if (runtime.workout.sessionType === "throws") renderPracticeSummary(); else renderWorkoutSummary();
  }

  function renderTrain() {
    const active = Boolean(runtime.workout), isThrows = active && runtime.workout.sessionType === "throws";
    $("#trainEmptyState").hidden = active;
    $("#activeWorkoutArea").hidden = !active || isThrows;
    $("#activeThrowPracticeArea").hidden = !active || !isThrows;
    $("#headerTitle").textContent = isThrows ? "Throws Practice" : "Workout";
    $("#headerEyebrow").textContent = active ? (runtime.workout.trainingStartedAt ? "SESSION IN PROGRESS" : "WARM-UP / PREP") : `LIFTLOG V${APP_VERSION}`;
    if (!active) return;
    ensureSessionPrep(runtime.workout);
    if (isThrows) renderPractice(); else renderLift();
    renderSessionPrepBanner();
    updatePrepHeader();
  }

  function renderLift() {
    const workout = runtime.workout;
    $("#workoutNameInput").value = workout.name || "";
    $("#workoutDateInput").value = workout.date || localDate();
    $("#workoutStartInput").value = workout.startTime || localTime();
    $("#bodyWeightInput").value = workout.bodyWeight || "";
    $("#sleepInput").value = workout.sleep || "";
    $("#energyInput").value = workout.energy || "";
    $("#sorenessInput").value = workout.soreness || "";
    $("#workoutNotesInput").value = workout.notes || "";
    $("#workoutDurationDisplay").value = formatDuration(sessionElapsedSeconds(workout));
    renderPowerSessionGuide();
    renderActiveExercises();
    renderWorkoutSummary();
  }

  function renderPractice() {
    const practice = runtime.workout;
    $("#practiceNameInput").value = practice.name || "";
    $("#practiceDateInput").value = practice.date || localDate();
    $("#practiceStartInput").value = practice.startTime || localTime();
    $("#practiceImplementInput").value = practice.implement || "Mixed";
    $("#practiceVenueInput").value = practice.venue || state.settings.venueMode;
    $("#practiceMarkUnitInput").value = practice.markUnit || "ft";
    $("#practiceConditionsInput").value = practice.conditions || "";
    $("#practiceNotesInput").value = practice.notes || "";
    $("#practiceReadinessDisplay").value = practice.readinessScore !== "" ? `${practice.readinessScore}/100` : "Not checked";
    $("#practiceDurationDisplay").value = formatDuration(sessionElapsedSeconds(practice));
    renderThrowBlocks();
    renderPracticeSummary();
    renderPracticeCoach();
  }

  function previousPerformance(exerciseId, name) {
    for (const workout of state.workouts) {
      if (workout.sessionType === "throws") continue;
      const entry = workout.exercises?.find(exercise => exercise.exerciseId === exerciseId || exercise.name === name);
      const sets = entry?.sets?.filter(hasLoggedReps).slice(0, 4) || [];
      if (sets.length) return `${formatCompactDate(workout.date)}: ${sets.map(set => `${set.weight || 0}×${set.reps}${set.difficulty ? ` ${difficultyLabel(set.difficulty)}` : ""}`).join(", ")}`;
    }
    return "No previous performance yet";
  }

  function difficultyLabel(value) { return ({ easy: "Easy", medium: "Medium", heavy: "Heavy", struggle: "Struggle", fail: "Fail" })[value] || ""; }
  function isPowerExercise(exercise) {
    const text = `${exercise.name || ""} ${exercise.category || ""}`.toLowerCase();
    return /power|jump|bound|throw|sprint|clean|snatch|plyometric|explosive|medicine ball/.test(text);
  }
  function basePlateStep(exercise) {
    const kg = state.settings.unit === "kg", name = String(exercise.name || "").toLowerCase(), category = String(exercise.category || "").toLowerCase();
    if (kg) return name.includes("squat") || name.includes("deadlift") || category.includes("lower") ? 2.5 : 1.25;
    return name.includes("squat") || name.includes("deadlift") || name.includes("leg press") || name.includes("hip thrust") ? 5 : 2.5;
  }
  function roundWeight(value, step = state.settings.unit === "kg" ? 1.25 : 2.5) { return Math.max(0, Math.round(number(value) / step) * step); }
  function adjustedFromDifficulty(weight, difficulty, exercise, live = true) {
    const current = number(weight), step = basePlateStep(exercise); if (!current) return 0;
    const rates = live ? { easy: .02, medium: 0, heavy: 0, struggle: -.035, fail: -.07 } : { easy: .025, medium: .0125, heavy: 0, struggle: -.03, fail: -.06 };
    let delta = current * (rates[difficulty] ?? 0);
    delta = clamp(delta, -step * 2, step * 2);
    if (difficulty === "easy" && delta > 0) delta = Math.max(step, delta);
    return roundWeight(current + delta, step);
  }
  function historicalExerciseSessions(exercise) {
    return state.workouts.filter(workout => workout.sessionType !== "throws").flatMap(workout => {
      const entry = workout.exercises?.find(item => item.exerciseId === exercise.exerciseId || item.name === exercise.name);
      if (!entry) return [];
      const sets = entry.sets.filter(set => set.done && number(set.weight) > 0 && number(set.reps) > 0);
      return sets.length ? [{ workout, sets }] : [];
    });
  }
  function bestSessionSet(session, targetReps) {
    const usable = session.sets.filter(set => set.difficulty !== "fail");
    const pool = usable.length ? usable : session.sets;
    const near = targetReps ? pool.filter(set => Math.abs(number(set.reps) - targetReps) <= 2) : pool;
    const candidates = near.length ? near : pool;
    return [...candidates].sort((a, b) => e1rm(b.weight, b.reps) - e1rm(a.weight, a.reps))[0];
  }
  function readinessLoadModifier() {
    const score = number(latestReadiness()?.score || runtime.workout?.readinessScore || 70);
    if (score < 45) return -.06; if (score < 60) return -.035; if (score < 72) return -.015; if (score >= 90) return .0125; return 0;
  }
  function strengthMaxKey(exercise) { return exercise?.exerciseId || exercise?.id || ""; }
  function strengthMaxEntry(exercise) {
    const key = strengthMaxKey(exercise);
    if (key && state.strengthMaxes?.[key]) return state.strengthMaxes[key];
    const normalizedName = String(exercise?.name || "").trim().toLowerCase();
    if (!normalizedName) return null;
    return Object.values(state.strengthMaxes || {}).find(entry => String(entry.exerciseName || "").trim().toLowerCase() === normalizedName) || null;
  }
  function strengthMaxValue(exercise) {
    const entry = strengthMaxEntry(exercise);
    return entry ? convertWeightUnit(entry.value, entry.unit || state.settings.unit, state.settings.unit) : 0;
  }
  function repMaxLoad(maxValue, reps, exercise) {
    const percent = repMaxPercent(reps), raw = number(maxValue) * percent;
    const step = exercise ? basePlateStep(exercise) : (state.settings.unit === "kg" ? 2.5 : 5);
    return { percent, raw, chartWeight: Math.round(raw), plateWeight: roundWeight(raw, step), step };
  }
  function maxBasedSuggestion(exercise, target, setIndex = 0) {
    const savedMax = strengthMaxValue(exercise);
    if (!savedMax) return null;
    const set = exercise.sets[Math.max(0, setIndex)] || {};
    const result = repMaxLoad(savedMax, target, exercise);
    let suggestion = result.raw * (1 + readinessLoadModifier());
    if (set.type === "warmup") {
      const warmupsBefore = exercise.sets.slice(0, setIndex + 1).filter(item => item.type === "warmup").length;
      suggestion *= [0.5, 0.65, 0.8, 0.9][Math.min(3, Math.max(0, warmupsBefore - 1))];
    }
    return { savedMax, percent: result.percent, weight: roundWeight(suggestion, result.step) };
  }

  function weightSuggestion(exercise, setIndex = 0) {
    const set = exercise.sets[Math.max(0, setIndex)] || {};
    const target = parseTargetReps(set.targetReps) || parseTargetReps(exercise.sets.find(item => item.targetReps)?.targetReps) || 5;
    const maxAnchor = maxBasedSuggestion(exercise, target, setIndex);
    const previousCurrent = exercise.sets.slice(0, setIndex).reverse().find(item => item.done && number(item.weight) > 0);
    if (previousCurrent) {
      const suggested = adjustedFromDifficulty(previousCurrent.weight, previousCurrent.difficulty || "heavy", exercise, true);
      const qualityRule = isPowerExercise(exercise) ? "Power work only progresses when every rep stays fast and technically clean." : "Live adjustment from the set you just completed.";
      return { weight: suggested, reason: `${difficultyLabel(previousCurrent.difficulty) || "Heavy"} at ${previousCurrent.weight} ${unitLabel()}. ${qualityRule}`, confidence: "Live", trend: previousCurrent.difficulty === "easy" ? "Small increase" : ["struggle","fail"].includes(previousCurrent.difficulty) ? "Reduced" : "Hold" };
    }

    const sessions = historicalExerciseSessions(exercise).slice(0, 6);
    if (sessions.length < 2) {
      if (maxAnchor) return { weight: maxAnchor.weight, reason: `${Math.round(maxAnchor.percent * 100)}% of your saved ${Math.round(maxAnchor.savedMax)} ${unitLabel()} workout max for ${target} reps, adjusted for today’s readiness and plate loading.`, confidence: "Saved max", trend: "Rep-max chart" };
      return { weight: null, reason: `Learning your weights: ${sessions.length}/2 prior sessions logged. Save a workout max in Progress to unlock an immediate rep-based suggestion.`, confidence: "Learning", trend: "Need more data" };
    }
    const profiles = sessions.map(session => {
      const setUsed = bestSessionSet(session, target);
      return { date: session.workout.date, weight: number(setUsed.weight), reps: number(setUsed.reps), difficulty: setUsed.difficulty || "heavy", estimate: e1rm(setUsed.weight, setUsed.reps) };
    }).filter(profile => profile.estimate > 0);
    if (profiles.length < 2) {
      if (maxAnchor) return { weight: maxAnchor.weight, reason: `${Math.round(maxAnchor.percent * 100)}% of your saved ${Math.round(maxAnchor.savedMax)} ${unitLabel()} workout max for ${target} reps.`, confidence: "Saved max", trend: "Rep-max chart" };
      return { weight: null, reason: "Log two completed weighted sessions or save a workout max to unlock recommendations.", confidence: "Learning", trend: "Need more data" };
    }

    const weights = profiles.map((_, index) => profiles.length - index);
    const estimatedMax = weightedAverage(profiles.map(profile => profile.estimate), weights);
    const repBased = estimatedMax / (1 + target / 30);
    const matchingMedian = median(profiles.filter(profile => Math.abs(profile.reps - target) <= 2).map(profile => profile.weight)) || median(profiles.map(profile => profile.weight));
    const recent = profiles[0];
    let suggestion = repBased * .58 + matchingMedian * .42;
    suggestion *= 1 + readinessLoadModifier();
    const recentAdjusted = adjustedFromDifficulty(recent.weight, recent.difficulty, exercise, false);
    suggestion = suggestion * .6 + recentAdjusted * .4;
    if (maxAnchor) suggestion = suggestion * .72 + maxAnchor.weight * .28;

    if (isPowerExercise(exercise)) {
      const recentBest = Math.max(...profiles.slice(0, 3).map(profile => profile.weight));
      suggestion = Math.min(suggestion, recentBest + basePlateStep(exercise));
      if (["heavy","struggle","fail"].includes(recent.difficulty)) suggestion = Math.min(suggestion, recent.weight);
    }

    const warmupsBefore = exercise.sets.slice(0, setIndex + 1).filter(item => item.type === "warmup").length;
    if (set.type === "warmup") suggestion *= [0.5, 0.65, 0.8, 0.9][Math.min(3, Math.max(0, warmupsBefore - 1))];
    const step = basePlateStep(exercise); suggestion = roundWeight(suggestion, step);

    const recentTrend = profiles.slice(0, 2).map(profile => profile.estimate); const olderTrend = profiles.slice(2, 4).map(profile => profile.estimate);
    const trendPercent = olderTrend.length ? ((median(recentTrend) - median(olderTrend)) / median(olderTrend)) * 100 : 0;
    const trend = trendPercent > 2 ? `Trending up ${Math.round(trendPercent)}%` : trendPercent < -2 ? `Trending down ${Math.abs(Math.round(trendPercent))}%` : "Stable trend";
    const confidence = profiles.length >= 5 ? "High confidence" : profiles.length >= 3 ? "Medium confidence" : "Early estimate";
    const maxNote = maxAnchor ? ` Saved max anchor: ${Math.round(maxAnchor.savedMax)} ${unitLabel()} at ${Math.round(maxAnchor.percent * 100)}%.` : "";
    return { weight: suggestion, reason: `${confidence} from ${profiles.length} recent sessions, target ${target} reps, latest ${recent.weight}×${recent.reps} (${difficultyLabel(recent.difficulty) || "Heavy"}).${maxNote}`, confidence, trend };
  }

  function renderPowerSessionGuide() {
    const card = $("#powerSessionGuide"); if (!card || !runtime.workout || runtime.workout.sessionType === "throws") return;
    const groups = [...new Set(runtime.workout.exercises.map(exercise => exercise.pairGroup).filter(Boolean))];
    if (!groups.length) { card.hidden = true; card.innerHTML = ""; return; }
    const readiness = number(runtime.workout.readinessScore || latestReadiness()?.score || 70);
    const readinessNote = readiness < 55 ? "Low-readiness rule: use the minimum planned power contacts and remove the pairing if speed is not there." : readiness >= 82 ? "High-readiness rule: complete the planned pairs, but never add contacts after speed falls." : "Quality rule: complete the planned contacts and stop the power portion before fatigue changes technique.";
    card.hidden = false;
    card.innerHTML = `<div class="section-heading"><div><p class="eyebrow">POWER-CONTRAST SESSION</p><h2>Fast first. Heavy second.</h2></div><span class="power-badge">${groups.length} pair${groups.length === 1 ? "" : "s"}</span></div><p class="muted">Perform the power movement, take a short reset, then complete the paired strength movement. Tap the lettered Power or Strength chip on an exercise to cycle through A, B, C, and later substitute options. Take the longer listed rest after the heavy movement before repeating the pair.</p><div class="power-rule-grid"><div><strong>1</strong><span>Explode</span></div><div><strong>2</strong><span>Lift heavy</span></div><div><strong>3</strong><span>Recover fully</span></div></div><div class="safety-note"><strong>Auto-regulation:</strong> ${escapeHtml(readinessNote)}</div>`;
  }

  function renderActiveExercises() {
    const list = $("#activeExerciseList"); list.innerHTML = "";
    const renderedPairs = new Set();
    runtime.workout.exercises.forEach((exercise, exerciseIndex) => {
      if (exercise.pairGroup && !renderedPairs.has(exercise.pairGroup)) {
        renderedPairs.add(exercise.pairGroup);
        const members = runtime.workout.exercises.filter(item => item.pairGroup === exercise.pairGroup);
        const banner = document.createElement("div"); banner.className = "contrast-pair-banner";
        const currentPairDescription = members.map(item => `${optionLetter(item.substituteIndex || 0)} ${item.pairRole || "Movement"}: ${item.name}`).join(" → ");
        const changedOption = members.some(item => number(item.substituteIndex) > 0);
        banner.innerHTML = `<div><span class="pair-letter">${escapeHtml(exercise.pairGroup)}</span><div><strong>Contrast pair ${escapeHtml(exercise.pairGroup)}</strong><p>${escapeHtml(changedOption ? currentPairDescription : (exercise.pairCue || currentPairDescription))}</p></div></div><span class="pair-count">${members.length} movements</span>`;
        list.appendChild(banner);
      }
      const fragment = $("#exerciseCardTemplate").content.cloneNode(true);
      const card = $(".exercise-card", fragment); card.dataset.exerciseId = exercise.id;
      if (exercise.pairGroup) card.classList.add("paired-exercise");
      const substituteCount = exercise.substituteOptions?.length || 1;
      const substituteLabel = optionLetter(exercise.substituteIndex || 0);
      const pairChip = exercise.pairGroup ? (substituteCount > 1 ? `<button type="button" class="pair-pill substitute-cycle-button" data-action="cycle-substitute" data-exercise-id="${exercise.id}" aria-label="Switch ${escapeHtml(exercise.pairRole || "movement")} substitute">${escapeHtml(substituteLabel)} · ${escapeHtml(exercise.pairRole || "Movement")} <span aria-hidden="true">↻</span></button>` : `<span class="pair-pill">${escapeHtml(substituteLabel)} · ${escapeHtml(exercise.pairRole || "Movement")}</span>`) : "";
      $(".exercise-category", fragment).innerHTML = `${escapeHtml(exercise.category || "Exercise")}${pairChip}`; $(".exercise-name", fragment).textContent = exercise.name;
      $(".previous-performance", fragment).textContent = previousPerformance(exercise.exerciseId, exercise.name);
      const nextSetIndex = exercise.sets.findIndex(set => !set.done);
      const suggestion = weightSuggestion(exercise, nextSetIndex >= 0 ? nextSetIndex : exercise.sets.length);
      $(".weight-suggestion", fragment).innerHTML = suggestion.weight != null ? `<div class="suggestion-top"><span>Suggested next weight: <strong>${suggestion.weight} ${unitLabel()}</strong></span><button class="text-button" data-action="apply-suggested-weight" data-exercise-id="${exercise.id}" data-weight="${suggestion.weight}">Use</button></div><div class="suggestion-tags"><span>${escapeHtml(suggestion.confidence || "Estimate")}</span><span>${escapeHtml(suggestion.trend || "Stable")}</span></div><small>${escapeHtml(suggestion.reason)}</small>` : `<div class="suggestion-tags"><span>${escapeHtml(suggestion.confidence || "Learning")}</span><span>${escapeHtml(suggestion.trend || "Need data")}</span></div><small>${escapeHtml(suggestion.reason)}</small>`;
      const menu = $(".exercise-menu-button", fragment); menu.dataset.action = "exercise-menu"; menu.dataset.exerciseId = exercise.id; menu.dataset.exerciseIndex = exerciseIndex;
      const setList = $(".set-list", fragment);
      exercise.sets.forEach((set, index) => {
        const row = document.createElement("div"); row.className = `set-row ${set.done ? "completed" : ""}`; row.dataset.setId = set.id;
        row.innerHTML = `<span class="set-number">${index + 1}</span>
          <select data-exercise-id="${exercise.id}" data-set-id="${set.id}" data-set-field="type" aria-label="Set ${index + 1} type"><option value="warmup" ${set.type === "warmup" ? "selected" : ""}>Warm-up</option><option value="working" ${set.type === "working" ? "selected" : ""}>Working</option><option value="backoff" ${set.type === "backoff" ? "selected" : ""}>Backoff</option><option value="drop" ${set.type === "drop" ? "selected" : ""}>Drop</option></select>
          <input type="number" inputmode="decimal" min="0" step="0.5" value="${escapeHtml(set.weight)}" placeholder="${unitLabel()}" data-exercise-id="${exercise.id}" data-set-id="${set.id}" data-set-field="weight" aria-label="Set ${index + 1} weight">
          <input type="text" inputmode="numeric" value="${escapeHtml(set.reps)}" placeholder="${escapeHtml(set.targetReps || "reps")}" data-exercise-id="${exercise.id}" data-set-id="${set.id}" data-set-field="reps" aria-label="Set ${index + 1} repetitions">
          <select data-exercise-id="${exercise.id}" data-set-id="${set.id}" data-set-field="difficulty" aria-label="Set ${index + 1} difficulty" ${state.settings.difficultyTracking ? "" : "disabled"}><option value="">—</option><option value="easy" ${set.difficulty === "easy" ? "selected" : ""}>Easy</option><option value="medium" ${set.difficulty === "medium" ? "selected" : ""}>Medium</option><option value="heavy" ${set.difficulty === "heavy" ? "selected" : ""}>Heavy</option><option value="struggle" ${set.difficulty === "struggle" ? "selected" : ""}>Struggle</option><option value="fail" ${set.difficulty === "fail" ? "selected" : ""}>Fail</option></select>
          <button class="done-button ${set.done ? "done" : ""}" data-action="toggle-set" data-exercise-id="${exercise.id}" data-set-id="${set.id}" aria-label="${set.done ? "Mark set incomplete" : "Mark set complete"}">${set.done ? "✓" : ""}</button>`;
        setList.appendChild(row);
      });
      const add = $(".add-set-button", fragment); add.dataset.action = "add-set"; add.dataset.exerciseId = exercise.id;
      const remove = $(".remove-set-button", fragment); remove.dataset.action = "remove-last-set"; remove.dataset.exerciseId = exercise.id; remove.disabled = exercise.sets.length <= 1;
      const note = $(".exercise-note-input", fragment); note.value = exercise.notes || ""; note.dataset.exerciseId = exercise.id; note.dataset.exerciseField = "notes";
      list.appendChild(fragment);
    });
    if (!runtime.workout.exercises.length) list.innerHTML = `<article class="card empty-state"><div class="empty-icon">＋</div><h2>Add your first exercise</h2><p>Search the exercise library or create a custom movement.</p></article>`;
  }

  function renderWorkoutSummary() {
    if (!runtime.workout || runtime.workout.sessionType === "throws") return;
    const complete = workoutCompletedSets(runtime.workout), total = workoutSets(runtime.workout).length, volume = workoutVolume(runtime.workout);
    $("#workoutLiveSummary").textContent = complete ? `${complete} of ${total} sets complete · ${formatNumber(volume)} ${unitLabel()} volume` : `${total} planned set${total === 1 ? "" : "s"} · no completed sets yet`;
  }


  function implementCoachCues(implement) {
    const name = String(implement || "Mixed").toLowerCase();
    if (name.includes("hammer")) return ["Relax the arms and let the orbit stay long.", "Keep heel-toe timing patient before accelerating.", "Build speed across turns instead of forcing the first turn."];
    if (name.includes("weight")) return ["Keep the implement long and centered through the entry.", "Stay balanced over the feet before adding speed.", "Finish the orbit before attacking the release."];
    if (name.includes("shot")) return ["Sweep into the middle without standing early.", "Separate, block, and finish tall.", "Let the lower body create the delivery before the arm finishes it."];
    if (name.includes("discus")) return ["Be patient out of the back and keep the sweep long.", "Land balanced in the middle before turning the right side.", "Use one cue and finish through the sector."];
    return ["Use one technical cue for the block.", "Keep the early attempts smooth and submaximal.", "Stop when quality drops instead of chasing volume."];
  }
  function blockCoachNote(block) {
    const done = block.attempts.filter(attempt => attempt.done); const min = number(block.targetMin) || 4;
    if (!done.length) return `Begin around 70–80% effort. Earn speed only after the first ${Math.min(3, min)} attempts feel balanced.`;
    const poor = done.filter(attempt => attempt.result === "foul" || ["forced","miss"].includes(attempt.quality)).length;
    const quality = done.filter(attempt => attempt.result === "clean" && ["smooth","good"].includes(attempt.quality)).length;
    if (poor / done.length >= .4) return "Quality is falling. Return to the main cue, lower the effort, and finish at the minimum target instead of forcing more throws.";
    if (done.length >= min && quality / done.length >= .65) return `Quality is stable. You may continue toward ${block.targetMax}, but stop after the first clear drop in rhythm or balance.`;
    if (done.length >= min) return "Minimum target reached. Take one full reset before deciding whether extra attempts will improve the session.";
    return `${min - done.length} quality attempt${min - done.length === 1 ? "" : "s"} to reach the minimum. Keep the cue simple.`;
  }
  function renderPracticeCoach() {
    const card = $("#practiceCoachCard"); if (!card || !runtime.workout || runtime.workout.sessionType !== "throws") return;
    const practice = runtime.workout, cues = implementCoachCues(practice.implement), attempts = practiceAttempts(practice, true);
    const poor = attempts.filter(attempt => attempt.result === "foul" || ["forced","miss"].includes(attempt.quality)).length;
    const readiness = number(practice.readinessScore || latestReadiness()?.score || 70);
    let strategy = readiness < 50 ? "Technique-only day: stay near the minimum attempts, use partial drills, and avoid chasing distance." : readiness < 70 ? "Controlled-quality day: build speed gradually and finish when timing begins to fade." : "Full-quality day: complete the planned ranges while every throw remains technically useful.";
    if (attempts.length >= 4 && poor / attempts.length >= .4) strategy = "The session is showing a quality drop. Reduce effort, simplify the drill, and use the minimum useful volume.";
    card.innerHTML = `<div class="section-heading"><div><p class="eyebrow">LIVE PRACTICE COACH</p><h2>${escapeHtml(practice.implement || "Throws")} session strategy</h2></div><span class="power-badge">${readiness}/100</span></div><p>${escapeHtml(strategy)}</p><div class="coach-cue-grid">${cues.map((cue, index) => `<div><strong>${index + 1}</strong><span>${escapeHtml(cue)}</span></div>`).join("")}</div><div class="safety-note"><strong>Stop rule:</strong> End a block when two attempts in a row are forced, badly off-balance, or clearly slower. More attempts only count when they improve the practice.</div>`;
  }

  function renderThrowBlocks() {
    const list = $("#throwBlockList");
    list.innerHTML = runtime.workout.blocks.map((block, blockIndex) => {
      const done = block.attempts.filter(attempt => attempt.done).length;
      return `<article class="card throw-block" data-block-id="${block.id}"><div class="throw-block-header"><div class="grow"><p class="eyebrow">${escapeHtml(block.implement || runtime.workout.implement)}</p><h2>${escapeHtml(block.name)}</h2><p class="muted small">Target ${block.targetMin}–${block.targetMax} quality attempts${block.optional ? " · optional" : ""}${block.cue ? ` · ${escapeHtml(block.cue)}` : ""}</p></div><div class="attempt-count"><strong>${done}</strong><span>done</span></div></div><div class="block-coach-note"><strong>Coach:</strong> ${escapeHtml(blockCoachNote(block))}</div>
        <div class="attempt-header"><span>#</span><span>MARK</span><span>RESULT</span><span>QUALITY</span><span>DONE</span></div>
        <div class="attempt-list">${block.attempts.map((attempt, index) => `<div class="attempt-row ${attempt.done ? "completed" : ""}"><span>${index + 1}</span><input type="number" inputmode="decimal" step="0.01" value="${escapeHtml(attempt.mark)}" placeholder="${escapeHtml(runtime.workout.markUnit || "ft")}" data-block-id="${block.id}" data-attempt-id="${attempt.id}" data-attempt-field="mark"><select data-block-id="${block.id}" data-attempt-id="${attempt.id}" data-attempt-field="result"><option value="clean" ${attempt.result === "clean" ? "selected" : ""}>Clean</option><option value="foul" ${attempt.result === "foul" ? "selected" : ""}>Foul</option><option value="skip" ${attempt.result === "skip" ? "selected" : ""}>Skip</option></select><select data-block-id="${block.id}" data-attempt-id="${attempt.id}" data-attempt-field="quality"><option value="">—</option><option value="smooth" ${attempt.quality === "smooth" ? "selected" : ""}>Smooth</option><option value="good" ${attempt.quality === "good" ? "selected" : ""}>Good</option><option value="forced" ${attempt.quality === "forced" ? "selected" : ""}>Forced</option><option value="miss" ${attempt.quality === "miss" ? "selected" : ""}>Miss</option></select><button class="done-button ${attempt.done ? "done" : ""}" data-action="toggle-attempt" data-block-id="${block.id}" data-attempt-id="${attempt.id}">${attempt.done ? "✓" : ""}</button></div>`).join("")}</div>
        <div class="throw-block-actions"><button class="button secondary compact" data-action="add-attempt" data-block-id="${block.id}" ${block.attempts.length >= block.targetMax ? "disabled" : ""}>＋ Throw</button><button class="button secondary compact" data-action="remove-attempt" data-block-id="${block.id}" ${block.attempts.length <= 1 ? "disabled" : ""}>− Last</button><button class="button danger-ghost compact" data-action="remove-throw-block" data-block-id="${block.id}">Remove block</button></div></article>`;
    }).join("");
    if (!runtime.workout.blocks.length) list.innerHTML = emptyBlock("No practice blocks", "Add a block such as standing throws, South Africans, winds, turns, or full throws.");
  }

  function renderPracticeSummary() {
    if (!runtime.workout || runtime.workout.sessionType !== "throws") return;
    const done = completedThrows(runtime.workout), total = practiceAttempts(runtime.workout).length;
    const clean = practiceAttempts(runtime.workout, true).filter(attempt => attempt.result === "clean").length;
    $("#practiceLiveSummary").textContent = done ? `${done} of ${total} attempts complete · ${clean} clean` : `${total} attempts planned · no completed throws yet`;
    renderPracticeCoach();
  }

  function findActiveExercise(id) { return runtime.workout?.exercises?.find(exercise => exercise.id === id); }
  function setHasUserData(set) { return Boolean(set?.done || String(set?.weight ?? "").trim() || String(set?.reps ?? "").trim() || set?.difficulty); }
  function applyExerciseSubstitute(exercise, nextIndex) {
    const options = exercise.substituteOptions || []; if (options.length < 2) return;
    const selected = options[nextIndex]; if (!selected) return;
    const libraryExercise = findExerciseByNameIn(state.exercises, selected.name);
    exercise.substituteIndex = nextIndex; exercise.exerciseId = libraryExercise?.id || selected.exerciseId || exercise.exerciseId; exercise.name = libraryExercise?.name || selected.name;
    exercise.category = libraryExercise?.category || selected.category || exercise.category; exercise.equipment = libraryExercise?.equipment || selected.equipment || exercise.equipment || "";
    exercise.sets = exercise.sets.map(set => ({ ...set, weight: "", reps: "", difficulty: "", done: false }));
    autosaveSession(); closeModal(); renderActiveExercises();
    toast(`${optionLetter(nextIndex)} ${exercise.pairRole || "option"}: ${exercise.name}`, "good", 3200);
  }
  function cycleExerciseSubstitute(exerciseId) {
    const exercise = findActiveExercise(exerciseId); if (!exercise) return;
    if (!Array.isArray(exercise.substituteOptions) || exercise.substituteOptions.length < 2) return toast("No substitutes are saved for this movement yet.");
    const nextIndex = ((number(exercise.substituteIndex) || 0) + 1) % exercise.substituteOptions.length;
    const next = exercise.substituteOptions[nextIndex];
    if (exercise.sets.some(setHasUserData)) {
      return openConfirmModal("Switch exercise option?", `Switch to ${optionLetter(nextIndex)} ${exercise.pairRole || "option"}: ${next.name}? Logged weights, reps, difficulty, and completion marks for this movement will be cleared.`, () => applyExerciseSubstitute(exercise, nextIndex), "Switch and clear sets");
    }
    applyExerciseSubstitute(exercise, nextIndex);
  }
  function findThrowBlock(id) { return runtime.workout?.blocks?.find(block => block.id === id); }

  function addExerciseToWorkout(exercise) {
    if (!runtime.workout || runtime.workout.sessionType === "throws") beginSession(newLift("Workout"));
    runtime.workout.exercises.push(exerciseRecord(exercise)); autosaveSession(); closeModal(); renderActiveExercises(); toast(`${exercise.name} added`, "good");
  }
  function addSet(exerciseId) {
    const exercise = findActiveExercise(exerciseId); if (!exercise) return;
    const previous = exercise.sets.at(-1);
    const suggestion = weightSuggestion(exercise, exercise.sets.length);
    exercise.sets.push({ id: uid(), type: previous?.type || "working", weight: suggestion.weight ?? previous?.weight ?? "", reps: "", targetReps: previous?.reps || previous?.targetReps || "", difficulty: "", done: false });
    autosaveSession(); renderActiveExercises();
  }
  function removeLastSet(exerciseId) { const exercise = findActiveExercise(exerciseId); if (!exercise || exercise.sets.length <= 1) return toast("Keep at least one set."); exercise.sets.pop(); autosaveSession(); renderActiveExercises(); }
  function applySuggestedWeight(exerciseId, value) {
    const exercise = findActiveExercise(exerciseId); if (!exercise) return;
    const set = exercise.sets.find(item => !item.done) || exercise.sets.at(-1); set.weight = value; autosaveSession(); renderActiveExercises(); toast(`Suggested ${value} ${unitLabel()} applied.`, "good");
  }
  function toggleSet(exerciseId, setId) {
    const exercise = findActiveExercise(exerciseId), set = exercise?.sets.find(item => item.id === setId); if (!set) return;
    if (!runtime.workout?.trainingStartedAt) {
      if (runtime.workout?.prepStatus === "completed") {
        toast("Warm-up complete — tap Start lift before logging the set.", "danger", 3800);
        renderSessionPrepBanner();
      } else {
        toast("Finish or skip the warm-up, then start the lift clock.", "danger", 3800);
        openRecommendedWarmup();
      }
      return;
    }
    if (!set.done && !hasLoggedReps(set)) return toast("Enter reps before completing the set.", "danger");
    set.done = !set.done;
    if (set.done && state.settings.autoWeightSuggestions) {
      const index = exercise.sets.findIndex(item => item.id === set.id), next = exercise.sets.slice(index + 1).find(item => !item.done);
      if (next && !number(next.weight) && number(set.weight)) {
        const nextIndex = exercise.sets.findIndex(item => item.id === next.id);
        const suggestion = weightSuggestion(exercise, nextIndex);
        next.weight = suggestion.weight ?? adjustedFromDifficulty(set.weight, set.difficulty || "heavy", exercise, true);
        toast(`${difficultyLabel(set.difficulty) || "Heavy"} set: next weight suggested at ${next.weight} ${unitLabel()}.`);
      }
      if (set.difficulty === "fail") toast("Failed rep logged. The next suggestion is reduced; continuing is allowed, but do not repeat the same failed load.", "danger", 4200);
    }
    autosaveSession(); renderActiveExercises();
    if (set.done && state.settings.autoStartRest && number(exercise.restSeconds) > 0) startRestTimer(exercise.restSeconds);
  }

  function addAttempt(blockId) { const block = findThrowBlock(blockId); if (!block || block.attempts.length >= block.targetMax) return; block.attempts.push(attemptRecord()); autosaveSession(); renderThrowBlocks(); }
  function removeAttempt(blockId) { const block = findThrowBlock(blockId); if (!block || block.attempts.length <= 1) return; block.attempts.pop(); autosaveSession(); renderThrowBlocks(); }
  function toggleAttempt(blockId, attemptId) {
    const attempt = findThrowBlock(blockId)?.attempts.find(item => item.id === attemptId); if (!attempt) return;
    if (!runtime.workout?.trainingStartedAt) {
      if (runtime.workout?.prepStatus === "completed") {
        toast("Warm-up complete — tap Start practice before logging the throw.", "danger", 3800);
        renderSessionPrepBanner();
      } else {
        toast("Finish or skip the warm-up, then start the practice clock.", "danger", 3800);
        openRecommendedWarmup();
      }
      return;
    }
    attempt.done = !attempt.done; autosaveSession(); renderThrowBlocks();
  }
  function addThrowBlock() {
    openModal("PRACTICE BLOCK", "Add a throws block", `<label>Block name<input id="newBlockName" placeholder="Power throws"></label><div class="field-grid three"><label>Implement<select id="newBlockImplement"><option>Discus</option><option>Shot Put</option><option>Hammer</option><option>Weight Throw</option><option>Medicine Ball</option><option>Mixed</option></select></label><label>Minimum throws<input id="newBlockMin" type="number" min="1" max="20" value="4"></label><label>Maximum throws<input id="newBlockMax" type="number" min="1" max="24" value="8"></label></div><label>Main cue<input id="newBlockCue" placeholder="One technical focus"></label><div class="modal-actions"><button class="button primary" data-action="save-throw-block">Add block</button><button class="button secondary" data-action="close-modal">Cancel</button></div>`);
  }
  function saveThrowBlock() {
    const name = $("#newBlockName").value.trim(); if (!name) return toast("Name the practice block.", "danger");
    runtime.workout.blocks.push(practiceBlockRecord({ name, implement: $("#newBlockImplement").value, targetMin: $("#newBlockMin").value, targetMax: $("#newBlockMax").value, cue: $("#newBlockCue").value.trim() }));
    autosaveSession(); closeModal(); renderThrowBlocks();
  }
  function removeThrowBlock(id) { const block = findThrowBlock(id); openConfirmModal("Remove practice block?", `${block?.name || "This block"} and its attempts will be removed.`, () => { runtime.workout.blocks = runtime.workout.blocks.filter(item => item.id !== id); autosaveSession(); closeModal(); renderThrowBlocks(); }, "Remove"); }

  function openExerciseMenu(exerciseId) {
    const exercise = findActiveExercise(exerciseId), index = runtime.workout.exercises.findIndex(item => item.id === exerciseId); if (!exercise) return;
    openModal("EXERCISE", exercise.name, `<div class="menu-list"><button class="button secondary" data-action="move-exercise-up" data-id="${exerciseId}" ${index === 0 ? "disabled" : ""}>↑ Move up</button><button class="button secondary" data-action="move-exercise-down" data-id="${exerciseId}" ${index === runtime.workout.exercises.length - 1 ? "disabled" : ""}>↓ Move down</button><button class="button secondary" data-action="duplicate-exercise" data-id="${exerciseId}">Duplicate exercise</button><button class="button secondary" data-action="set-rest-time" data-id="${exerciseId}">Rest: ${formatDuration(exercise.restSeconds)}</button><button class="button secondary" data-action="open-rep-max" data-id="${exerciseId}">Rep-max calculator / saved max</button><button class="button danger-ghost" data-action="remove-exercise" data-id="${exerciseId}">Remove exercise</button></div>`);
  }
  function moveExercise(id, direction) { const index = runtime.workout.exercises.findIndex(item => item.id === id), next = index + direction; if (index < 0 || next < 0 || next >= runtime.workout.exercises.length) return; [runtime.workout.exercises[index], runtime.workout.exercises[next]] = [runtime.workout.exercises[next], runtime.workout.exercises[index]]; autosaveSession(); closeModal(); renderActiveExercises(); }
  function removeExercise(id) { const exercise = findActiveExercise(id); openConfirmModal("Remove exercise?", `${exercise?.name || "This exercise"} and its sets will be removed.`, () => { runtime.workout.exercises = runtime.workout.exercises.filter(item => item.id !== id); autosaveSession(); closeModal(); renderActiveExercises(); }, "Remove"); }

  function finishWorkout() {
    if (!runtime.workout || runtime.workout.sessionType === "throws") return;
    if (!runtime.workout.trainingStartedAt) return toast("Start the lift after the warm-up before finishing.", "danger");
    const logged = workoutSets(runtime.workout).filter(hasLoggedReps); if (!runtime.workout.exercises.length || !logged.length) return toast("Log at least one set before finishing.", "danger");
    const incomplete = logged.filter(set => !set.done).length;
    if (incomplete) return openConfirmModal("Finish with unchecked sets?", `${incomplete} logged set${incomplete === 1 ? " is" : "s are"} unchecked but will still be saved.`, completeSessionSave, "Finish workout");
    completeSessionSave();
  }
  function finishPractice() {
    if (!runtime.workout || runtime.workout.sessionType !== "throws") return;
    if (!runtime.workout.trainingStartedAt) return toast("Start the practice after the warm-up before finishing.", "danger");
    if (!completedThrows(runtime.workout)) return toast("Complete at least one throw before finishing.", "danger");
    completeSessionSave();
  }

  function detectPRs(workout) {
    if (workout.sessionType === "throws") return [];
    const results = [];
    for (const exercise of workout.exercises) {
      const currentSets = exercise.sets.filter(set => number(set.reps) > 0 && number(set.weight) > 0); if (!currentSets.length) continue;
      const previousSets = state.workouts.filter(item => item.sessionType !== "throws").flatMap(item => (item.exercises || []).filter(entry => entry.exerciseId === exercise.exerciseId || entry.name === exercise.name).flatMap(entry => entry.sets || [])).filter(set => number(set.reps) > 0 && number(set.weight) > 0);
      const oldMax = Math.max(0, ...previousSets.map(set => number(set.weight))), oldE = Math.max(0, ...previousSets.map(set => e1rm(set.weight, set.reps)));
      const curMax = Math.max(0, ...currentSets.map(set => number(set.weight))), curE = Math.max(0, ...currentSets.map(set => e1rm(set.weight, set.reps)));
      if (curMax > oldMax && oldMax > 0) results.push(`${exercise.name}: heaviest weight PR (${curMax} ${unitLabel()})`);
      if (curE > oldE * 1.005 && oldE > 0) results.push(`${exercise.name}: estimated 1RM PR (${Math.round(curE)} ${unitLabel()})`);
      if (!previousSets.length) results.push(`${exercise.name}: first logged performance`);
    }
    return [...new Set(results)];
  }

  function completeSessionSave() {
    closeModal();
    closePrepDrawer();
    const session = runtime.workout, now = new Date();
    const clockStart = sessionClockStart(session) || now;
    session.name = session.name.trim() || (session.sessionType === "throws" ? "Throws Practice" : "Workout");
    session.endTime = localTime(now);
    session.finishedAt = now.toISOString();
    session.durationSec = Math.max(0, Math.round((now - clockStart) / 1000));
    if (session.sessionType === "lift") session.exercises = session.exercises.map(exercise => ({ ...exercise, sets: exercise.sets.filter(set => hasLoggedReps(set) || number(set.weight) > 0 || set.done) })).filter(exercise => exercise.sets.length);
    else session.blocks = session.blocks.map(block => ({ ...block, attempts: block.attempts.filter(attempt => attempt.done || attempt.mark || attempt.note) })).filter(block => block.attempts.length);
    const prs = detectPRs(session);
    state.workouts.unshift(clone(session));
    runtime.lastCompletedSession = clone(session);
    state.draft = null;
    runtime.workout = null;
    clearInterval(runtime.workoutTick);
    resetPrepState();
    saveState(true);
    switchView("home");
    const metricHtml = session.sessionType === "throws"
      ? `<div class="metric-grid"><div class="metric-card"><strong>${completedThrows(session)}</strong><span>Throws</span></div><div class="metric-card"><strong>${session.blocks.length}</strong><span>Blocks</span></div><div class="metric-card"><strong>${formatDuration(session.durationSec)}</strong><span>Duration</span></div></div>`
      : `<div class="metric-grid"><div class="metric-card"><strong>${workoutCompletedSets(session)}</strong><span>Sets</span></div><div class="metric-card"><strong>${formatNumber(workoutVolume(session))}</strong><span>${unitLabel()} volume</span></div><div class="metric-card"><strong>${formatDuration(session.durationSec)}</strong><span>Duration</span></div></div>`;
    openModal("SESSION COMPLETE", session.name, `${metricHtml}${prs.length ? `<div class="pr-banner">🏆 ${prs.map(escapeHtml).join("<br>")}</div>` : `<p class="muted">Saved. The next plan will use this information.</p>`}<div class="modal-actions"><button class="button primary" data-action="start-cooldown-recommended">Guided cooldown</button><button class="button secondary" data-action="view-workout" data-id="${session.id}">View session</button><button class="button secondary" data-action="close-modal">Done</button></div>`);
  }

  function saveDraftAction() {
    if (!runtime.workout) return;
    autosaveSession();
    closePrepDrawer();
    toast("Session draft saved.", "good");
    switchView("home");
  }

  function discardWorkout() {
    if (!runtime.workout) return;
    openConfirmModal("Discard session?", "This removes the current draft and cannot be undone.", () => {
      const discardedId = runtime.workout?.id;
      runtime.workout = null;
      state.draft = null;
      clearInterval(runtime.workoutTick);
      if (runtime.prep.linkedSessionId === discardedId) resetPrepState();
      saveState(true);
      closeModal();
      closePrepDrawer();
      switchView("home");
    }, "Discard");
  }

  function templateSearchText(template) {
    const details = template.sessionType === "throws"
      ? (template.blocks || []).map(block => `${block.name} ${block.implement || ""} ${block.cue || ""}`).join(" ")
      : (template.exercises || []).map(item => `${item.exerciseName} ${item.notes || ""}`).join(" ");
    return `${template.name} ${template.description || ""} ${template.category || ""} ${template.implement || ""} ${template.legacySource || ""} ${details}`.toLowerCase();
  }

  function renderPlanFilters() {
    const select = $("#planCategoryFilter");
    if (!select) return;
    const categories = [...new Set(state.templates.map(template => template.category || "Custom"))].sort((a,b) => a.localeCompare(b));
    select.innerHTML = `<option value="All">All categories</option>${categories.map(category => `<option value="${escapeHtml(category)}" ${runtime.planCategory === category ? "selected" : ""}>${escapeHtml(category)}</option>`).join("")}`;
    select.value = categories.includes(runtime.planCategory) ? runtime.planCategory : "All";
    runtime.planCategory = select.value;
  }

  function renderTemplates() {
    const list = $("#templateList"), mode = state.settings.trainingMode, venue = state.settings.venueMode;
    if (!list) return;
    renderPlanFilters();
    const query = runtime.planSearchQuery.trim().toLowerCase();
    const filtered = state.templates.filter(template =>
      (runtime.planCategory === "All" || (template.category || "Custom") === runtime.planCategory) &&
      (!query || templateSearchText(template).includes(query))
    );
    const count = $("#planSearchCount");
    if (count) count.textContent = `${filtered.length} of ${state.templates.length} plans`;
    const clearButton = $("#clearPlanSearchButton");
    if (clearButton) clearButton.hidden = !query && runtime.planCategory === "All";
    if (!filtered.length) {
      list.innerHTML = emptyBlock("No matching plans", "Search a different exercise, event, training goal, or category.");
      return;
    }
    const order = ["Recommended", "Strength", "Hypertrophy", "Power", "Throws", "Plyometrics", "Core", "Conditioning", "Recovery", "Custom"];
    const groups = new Map();
    filtered.forEach(template => {
      const category = template.category || "Custom"; if (!groups.has(category)) groups.set(category, []); groups.get(category).push(template);
    });
    const sorted = [...groups.entries()].sort((a,b) => (order.indexOf(a[0]) < 0 ? 99 : order.indexOf(a[0])) - (order.indexOf(b[0]) < 0 ? 99 : order.indexOf(b[0])) || a[0].localeCompare(b[0]));
    list.innerHTML = sorted.map(([category, templates]) => `<section class="template-group"><div class="template-group-heading"><span>${escapeHtml(category)}</span><small>${templates.length} plan${templates.length === 1 ? "" : "s"}</small></div>${templates.sort((a,b)=>a.name.localeCompare(b.name)).map(template => {
      const recommended = (template.modeTags || []).includes(mode) && ((template.modeTags || []).includes(venue) || template.sessionType !== "throws");
      const detail = template.sessionType === "throws" ? (template.blocks || []).map(block => `<li>${escapeHtml(block.name)} — ${block.targetMin}–${block.targetMax} attempts</li>`).join("") : (template.exercises || []).map(item => { const optionCount = substituteNamesFor(item.exerciseName, item.pairRole, item.substitutes).length; return `<li class="${item.pairGroup ? "template-paired" : ""}">${item.pairGroup ? `<span class="mini-pair-badge">A · ${escapeHtml(item.pairRole || "Movement")}</span>` : ""}${escapeHtml(item.exerciseName)} — ${item.sets} × ${escapeHtml(item.reps || "—")}${optionCount > 1 ? `<small class="substitute-count">${optionCount} options</small>` : ""}</li>`; }).join("");
      return `<div class="template-card ${recommended ? "recommended-template" : ""}"><div class="list-row"><div class="grow"><div class="pill-row"><span class="pill">${template.sessionType === "throws" ? "Practice tracker" : "Set tracker"}</span>${template.legacySource === "V3" ? `<span class="pill legacy-plan-pill">V3 classic</span>` : `<span class="pill newest-plan-pill">V7+</span>`}${recommended ? `<span class="pill">Fits current mode</span>` : ""}</div><h3 class="list-title">${escapeHtml(template.name)}</h3><div class="list-meta">${escapeHtml(template.description || "")}</div></div><button class="button primary compact" data-action="start-template" data-id="${template.id}">Start</button></div><ol class="template-exercises">${detail}</ol><div class="template-actions">${template.sessionType === "lift" ? `<button class="button secondary compact" data-action="edit-template" data-id="${template.id}">Edit</button>` : ""}<button class="button secondary compact" data-action="duplicate-template" data-id="${template.id}">Duplicate</button>${template.builtIn ? "" : `<button class="button danger-ghost compact" data-action="delete-template" data-id="${template.id}">Delete</button>`}</div></div>`;
    }).join("")}</section>`).join("");
  }

  function chooseTemplateType() { openModal("NEW PLAN", "What are you building?", `<div class="choice-grid"><button class="choice-card" data-action="new-lift-template"><strong>Lift routine</strong><span>Exercises with sets, reps, weight, and difficulty</span></button><button class="choice-card" data-action="new-throw-template"><strong>Throws practice</strong><span>Practice blocks with 4–8 attempt tracking</span></button></div><div class="modal-actions"><button class="button secondary" data-action="close-modal">Cancel</button></div>`); }
  function openTemplateEditor(templateId = null) {
    const existing = state.templates.find(item => item.id === templateId);
    runtime.templateDraft = existing ? clone(existing) : { id: uid(), sessionType: "lift", name: "", category: "Custom", description: "", duration: 60, exercises: [] };
    if (runtime.templateDraft.sessionType === "throws") return renderThrowTemplateEditor();
    renderLiftTemplateEditor();
  }
  function renderLiftTemplateEditor() {
    const template = runtime.templateDraft;
    openModal("ROUTINE BUILDER", template.name || "New lift routine", `<div class="field-grid three"><label>Name<input id="templateNameInput" value="${escapeHtml(template.name)}" placeholder="Lower Strength"></label><label>Type<select id="templateCategoryInput">${["Strength","Hypertrophy","Power","Plyometrics","Conditioning","Recovery","Custom"].map(category => `<option ${category === (template.category || "Custom") ? "selected" : ""}>${category}</option>`).join("")}</select></label><label>Minutes<input id="templateDurationInput" type="number" min="10" max="180" value="${template.duration || 60}"></label></div><label>Description<textarea id="templateDescriptionInput" rows="2">${escapeHtml(template.description || "")}</textarea></label><div class="section-heading" style="margin-top:16px"><h3 style="margin:0">Exercises</h3><button class="button secondary compact" data-action="template-add-exercise">＋ Add</button></div><div id="templateExerciseRows">${template.exercises.length ? template.exercises.map((item,index) => `<div class="card mini-builder" data-template-item-id="${item.id}"><div class="list-row"><strong>${escapeHtml(item.exerciseName)}</strong><div><button class="icon-button" data-action="template-move-up" data-id="${item.id}" ${index===0?"disabled":""}>↑</button><button class="icon-button" data-action="template-move-down" data-id="${item.id}" ${index===template.exercises.length-1?"disabled":""}>↓</button><button class="icon-button" data-action="template-remove-exercise" data-id="${item.id}">✕</button></div></div><div class="field-grid three"><label>Sets<input type="number" min="1" max="20" value="${item.sets}" data-template-id="${item.id}" data-template-field="sets"></label><label>Reps<input value="${escapeHtml(item.reps)}" data-template-id="${item.id}" data-template-field="reps"></label><label>Rest sec<input type="number" min="0" max="900" value="${item.restSeconds}" data-template-id="${item.id}" data-template-field="restSeconds"></label></div><div class="field-grid two"><label>Pair group<input value="${escapeHtml(item.pairGroup || "")}" maxlength="3" placeholder="A" data-template-id="${item.id}" data-template-field="pairGroup"></label><label>Pair role<select data-template-id="${item.id}" data-template-field="pairRole"><option value="" ${!item.pairRole ? "selected" : ""}>Not paired</option><option value="Power" ${item.pairRole === "Power" ? "selected" : ""}>Power / explosive</option><option value="Strength" ${item.pairRole === "Strength" ? "selected" : ""}>Strength / heavy</option><option value="Support" ${item.pairRole === "Support" ? "selected" : ""}>Support</option></select></label></div><label>Pair instruction<input value="${escapeHtml(item.pairCue || "")}" placeholder="A1 jump → A2 squat" data-template-id="${item.id}" data-template-field="pairCue"></label><label>Substitute options<input value="${escapeHtml(parseSubstituteNames(item.substitutes).join(", "))}" placeholder="Front Squat, Trap Bar Deadlift, Box Squat" data-template-id="${item.id}" data-template-field="substitutes"></label><p class="muted small substitute-builder-help">The listed exercise is option A. Each comma-separated substitute becomes B, C, D, and so on.</p><label>Note<input value="${escapeHtml(item.notes || "")}" data-template-id="${item.id}" data-template-field="notes"></label></div>`).join("") : `<p class="muted">No exercises yet.</p>`}</div><div class="modal-actions"><button class="button primary" data-action="save-template">Save routine</button><button class="button secondary" data-action="close-modal">Cancel</button></div>`);
  }
  function renderThrowTemplateEditor() {
    const template = runtime.templateDraft;
    openModal("PRACTICE BUILDER", template.name || "New throws practice", `<div class="field-grid three"><label>Name<input id="templateNameInput" value="${escapeHtml(template.name)}" placeholder="Hammer technique"></label><label>Implement<select id="throwTemplateImplement"><option ${template.implement==="Discus"?"selected":""}>Discus</option><option ${template.implement==="Shot Put"?"selected":""}>Shot Put</option><option ${template.implement==="Hammer"?"selected":""}>Hammer</option><option ${template.implement==="Weight Throw"?"selected":""}>Weight Throw</option><option ${template.implement==="Mixed"?"selected":""}>Mixed</option></select></label><label>Minutes<input id="templateDurationInput" type="number" min="10" max="180" value="${template.duration || 60}"></label></div><label>Description<textarea id="templateDescriptionInput" rows="2">${escapeHtml(template.description || "")}</textarea></label><div class="section-heading" style="margin-top:16px"><h3 style="margin:0">Practice blocks</h3><button class="button secondary compact" data-action="template-add-block">＋ Block</button></div>${(template.blocks || []).map((block,index) => `<div class="card mini-builder"><div class="list-row"><strong>Block ${index+1}</strong><button class="icon-button" data-action="template-remove-block" data-id="${block.id}">✕</button></div><label>Name<input value="${escapeHtml(block.name)}" data-block-template-id="${block.id}" data-block-template-field="name"></label><div class="field-grid three"><label>Min<input type="number" value="${block.targetMin}" data-block-template-id="${block.id}" data-block-template-field="targetMin"></label><label>Max<input type="number" value="${block.targetMax}" data-block-template-id="${block.id}" data-block-template-field="targetMax"></label><label>Implement<input value="${escapeHtml(block.implement || template.implement || "Mixed")}" data-block-template-id="${block.id}" data-block-template-field="implement"></label></div><label>Cue<input value="${escapeHtml(block.cue || "")}" data-block-template-id="${block.id}" data-block-template-field="cue"></label></div>`).join("")}<div class="modal-actions"><button class="button primary" data-action="save-template">Save practice</button><button class="button secondary" data-action="close-modal">Cancel</button></div>`);
  }
  function saveTemplate() {
    const draft = runtime.templateDraft; if (!draft) return;
    draft.name = $("#templateNameInput")?.value.trim() || draft.name; draft.description = $("#templateDescriptionInput")?.value.trim() || ""; draft.duration = clamp(number($("#templateDurationInput")?.value) || 60, 10, 180);
    if (draft.sessionType === "throws") { draft.implement = $("#throwTemplateImplement")?.value || draft.implement || "Mixed"; draft.category = "Throws"; draft.venue = ["Weight Throw"].includes(draft.implement) ? "indoor" : "outdoor"; if (!draft.blocks?.length) return toast("Add at least one practice block.", "danger"); }
    else { draft.category = $("#templateCategoryInput")?.value || "Custom"; draft.exercises = draft.exercises.map(item => ({ ...item, substitutes: parseSubstituteNames(item.substitutes) })); if (!draft.exercises.length) return toast("Add at least one exercise.", "danger"); }
    if (!draft.name) return toast("Give the plan a name.", "danger"); draft.builtIn = false;
    const index = state.templates.findIndex(item => item.id === draft.id); if (index >= 0) state.templates[index] = clone(draft); else state.templates.push(clone(draft));
    saveState(true); closeModal(); renderTemplates(); toast("Plan saved.", "good");
  }
  function moveTemplateExercise(id, direction) { const list = runtime.templateDraft.exercises, index = list.findIndex(item => item.id === id), next = index + direction; if (index < 0 || next < 0 || next >= list.length) return; [list[index],list[next]]=[list[next],list[index]]; renderLiftTemplateEditor(); }
  function duplicateTemplate(id) { const source = state.templates.find(item => item.id === id); if (!source) return; const copy = clone(source); copy.id = uid(); copy.name += " Copy"; copy.builtIn = false; if (copy.exercises) copy.exercises = copy.exercises.map(item => ({...item,id:uid()})); if (copy.blocks) copy.blocks = copy.blocks.map(item => ({...item,id:uid()})); state.templates.push(copy); saveState(true); renderTemplates(); toast("Plan duplicated."); }
  function deleteTemplate(id) { const template = state.templates.find(item => item.id === id); openConfirmModal("Delete plan?", `${template?.name || "This plan"} will be deleted.`, () => { state.templates = state.templates.filter(item => item.id !== id); saveState(true); closeModal(); renderTemplates(); }, "Delete"); }

  function exerciseCategories() { return ["All", ...new Set(state.exercises.map(exercise => exercise.category).filter(Boolean))].sort((a,b) => a === "All" ? -1 : b === "All" ? 1 : a.localeCompare(b)); }
  function exercisePickerMatches() { const query = runtime.exercisePickerQuery.trim().toLowerCase(); return state.exercises.filter(exercise => (runtime.exercisePickerCategory === "All" || exercise.category === runtime.exercisePickerCategory) && (!query || `${exercise.name} ${exercise.category} ${exercise.equipment}`.toLowerCase().includes(query))).slice(0,100); }
  function exercisePickerRowsHtml() { const matches = exercisePickerMatches(); return matches.length ? matches.map(exercise => `<div class="picker-row"><div class="grow"><strong>${escapeHtml(exercise.name)}</strong><div class="list-meta">${escapeHtml(exercise.category)} · ${escapeHtml(exercise.equipment || "Other")}</div></div><button class="button primary compact" data-action="pick-exercise" data-id="${exercise.id}">Add</button></div>`).join("") : `<p class="muted">No exercises match your search.</p>`; }
  function openExercisePicker(mode = "workout") { runtime.exercisePickerMode = mode; runtime.exercisePickerQuery = ""; runtime.exercisePickerCategory = "All"; renderExercisePicker(); }
  function updateExercisePickerResults() { const results = $("#exercisePickerResults"); if (results) results.innerHTML = exercisePickerRowsHtml(); $$(".category-tab", $("#modalContent")).forEach(button => button.classList.toggle("active", button.dataset.category === runtime.exercisePickerCategory)); const count = $("#exercisePickerCount"); if (count) count.textContent = `${exercisePickerMatches().length} exercises`; }
  function renderExercisePicker() {
    openModal("EXERCISE LIBRARY", "Add exercise", `<label class="search-field"><span>⌕</span><input id="exercisePickerSearch" value="${escapeHtml(runtime.exercisePickerQuery)}" placeholder="Search exercises" autocomplete="off" autocorrect="off" spellcheck="false"></label><div class="picker-summary"><span id="exercisePickerCount">${exercisePickerMatches().length} exercises</span><span>Search stays focused while you type.</span></div><div class="category-tabs">${exerciseCategories().map(item => `<button class="category-tab ${item === runtime.exercisePickerCategory ? "active" : ""}" data-action="picker-category" data-category="${escapeHtml(item)}">${escapeHtml(item)}</button>`).join("")}</div><div class="exercise-picker-list" id="exercisePickerResults">${exercisePickerRowsHtml()}</div><div class="modal-actions"><button class="button secondary" data-action="new-custom-exercise">＋ Custom exercise</button><button class="button secondary" data-action="close-modal">Close</button></div>`);
    const search = $("#exercisePickerSearch"); search?.addEventListener("input", event => { runtime.exercisePickerQuery = event.target.value; updateExercisePickerResults(); }); setTimeout(() => search?.focus({ preventScroll:true }),80);
  }
  function chooseExercise(id) { const exercise = state.exercises.find(item => item.id === id); if (!exercise) return; if (runtime.exercisePickerMode === "template") { runtime.templateDraft.exercises.push({ id:uid(), exerciseId:exercise.id, exerciseName:exercise.name, sets:3, reps:"8", restSeconds:state.settings.defaultRestSeconds, notes:"", pairGroup:"", pairRole:"", pairCue:"", substitutes:[] }); renderLiftTemplateEditor(); } else addExerciseToWorkout(exercise); }
  function openCustomExerciseForm() { openModal("CUSTOM EXERCISE", "Create exercise", `<label>Name<input id="customExerciseName"></label><label>Category<select id="customExerciseCategory">${exerciseCategories().filter(item=>item!=="All").map(item=>`<option>${escapeHtml(item)}</option>`).join("")}<option>Custom</option></select></label><label>Equipment<input id="customExerciseEquipment"></label><div class="modal-actions"><button class="button primary" data-action="save-custom-exercise">Create and add</button><button class="button secondary" data-action="close-modal">Cancel</button></div>`); }
  function saveCustomExercise() { const name=$("#customExerciseName").value.trim(); if(!name)return toast("Enter an exercise name.","danger"); if(findExerciseByNameIn(state.exercises,name))return toast("That exercise already exists.","danger"); const exercise={id:uid(),name,category:$("#customExerciseCategory").value||"Custom",equipment:$("#customExerciseEquipment").value.trim()||"Other",custom:true}; state.exercises.push(exercise); saveState(true); chooseExercise(exercise.id); }

  function renderHistory() {
    const monthSelect=$("#historyMonthFilter"), current=monthSelect.value||"all", months=[...new Set(state.workouts.map(workout=>workout.date.slice(0,7)))].sort().reverse();
    monthSelect.innerHTML=`<option value="all">All months</option>${months.map(month=>{const[y,m]=month.split("-").map(Number);return `<option value="${month}">${new Date(y,m-1,1).toLocaleDateString(undefined,{month:"long",year:"numeric"})}</option>`}).join("")}`; monthSelect.value=months.includes(current)?current:"all";
    const query=$("#historySearchInput").value.trim().toLowerCase(), month=monthSelect.value;
    const filtered=state.workouts.filter(session=>{const content=session.sessionType==="throws"?(session.blocks||[]).map(block=>block.name).join(" "):(session.exercises||[]).map(exercise=>exercise.name).join(" ");return(!query||`${session.name} ${content}`.toLowerCase().includes(query))&&(month==="all"||session.date.startsWith(month));});
    $("#historyList").innerHTML=filtered.length?filtered.map(sessionListItem).join(""):emptyBlock("No matching sessions","Try a different search or month.");
  }
  function viewWorkout(id) {
    const session=state.workouts.find(item=>item.id===id); if(!session)return;
    if(session.sessionType==="throws"){
      const best=Math.max(0,...practiceAttempts(session,true).filter(a=>a.result==="clean").map(a=>number(a.mark)));
      openModal("PRACTICE DETAILS",session.name,`<div class="list-meta">${formatDate(session.date)}${session.startTime?` · ${formatTime(session.startTime)}`:""}${session.durationSec?` · ${formatDuration(session.durationSec)}`:""}</div><div class="metric-grid"><div class="metric-card"><strong>${completedThrows(session)}</strong><span>Throws</span></div><div class="metric-card"><strong>${best||"—"}</strong><span>Best ${escapeHtml(session.markUnit||"")}</span></div><div class="metric-card"><strong>${session.blocks.length}</strong><span>Blocks</span></div></div>${session.blocks.map(block=>`<div class="detail-exercise"><strong>${escapeHtml(block.name)}</strong><div class="detail-set-grid">${block.attempts.filter(a=>a.done).map((a,index)=>`<span class="detail-set">${index+1}. ${a.result}${a.mark?` · ${escapeHtml(a.mark)} ${escapeHtml(session.markUnit)}`:""}${a.quality?` · ${escapeHtml(a.quality)}`:""}</span>`).join("")}</div></div>`).join("")}${session.notes?`<div class="warning-box"><strong>Practice notes</strong><p>${escapeHtml(session.notes)}</p></div>`:""}<div class="modal-actions"><button class="button primary" data-action="repeat-workout" data-id="${session.id}">Repeat practice</button><button class="button secondary" data-action="close-modal">Close</button><button class="button danger-ghost" data-action="delete-workout" data-id="${session.id}">Delete</button></div>`);
    } else {
      openModal("WORKOUT DETAILS",session.name,`<div class="list-meta">${formatDate(session.date)}${session.startTime?` · ${formatTime(session.startTime)}`:""}${session.durationSec?` · ${formatDuration(session.durationSec)}`:""}</div><div class="metric-grid"><div class="metric-card"><strong>${workoutCompletedSets(session)}</strong><span>Sets</span></div><div class="metric-card"><strong>${formatNumber(workoutVolume(session))}</strong><span>${unitLabel()} volume</span></div><div class="metric-card"><strong>${session.exercises.length}</strong><span>Exercises</span></div></div>${session.exercises.map(exercise=>`<div class="detail-exercise"><strong>${escapeHtml(exercise.name)}</strong><div class="detail-set-grid">${exercise.sets.map((set,index)=>`<span class="detail-set">${index+1}. ${escapeHtml(set.weight||"0")} × ${escapeHtml(set.reps||"0")}${set.difficulty?` · ${difficultyLabel(set.difficulty)}`:""}</span>`).join("")}</div>${exercise.notes?`<p class="muted small">${escapeHtml(exercise.notes)}</p>`:""}</div>`).join("")}${session.notes?`<div class="warning-box"><strong>Notes</strong><p>${escapeHtml(session.notes)}</p></div>`:""}<div class="modal-actions"><button class="button primary" data-action="repeat-workout" data-id="${session.id}">Repeat workout</button><button class="button secondary" data-action="close-modal">Close</button><button class="button danger-ghost" data-action="delete-workout" data-id="${session.id}">Delete</button></div>`);
    }
  }
  function repeatWorkout(id) { const source=state.workouts.find(item=>item.id===id); if(!source)return; let session;if(source.sessionType==="throws"){session=newPractice(source.name);session.implement=source.implement;session.venue=source.venue;session.markUnit=source.markUnit;session.blocks=source.blocks.map(block=>({...clone(block),id:uid(),attempts:Array.from({length:block.targetMin||4},attemptRecord)}));}else{session=newLift(source.name);session.exercises=source.exercises.map(entry=>({id:uid(),exerciseId:entry.exerciseId,name:entry.name,category:entry.category,notes:"",restSeconds:entry.restSeconds||120,sets:entry.sets.map(set=>({id:uid(),type:set.type||"working",weight:set.weight||"",reps:"",targetReps:set.reps||set.targetReps||"",difficulty:"",done:false}))}));}closeModal();beginSession(session);}
  function deleteWorkout(id){openConfirmModal("Delete session?","This session will be permanently removed.",()=>{state.workouts=state.workouts.filter(item=>item.id!==id);saveState(true);closeModal();renderHistory();renderHome();toast("Session deleted.");},"Delete");}

  function progressExerciseIds(){const ids=[],seen=new Set();state.workouts.filter(w=>w.sessionType!=="throws").forEach(workout=>(workout.exercises||[]).forEach(exercise=>{const key=exercise.exerciseId||exercise.name;if(!seen.has(key)){seen.add(key);ids.push({id:key,name:exercise.name});}}));return ids.sort((a,b)=>a.name.localeCompare(b.name));}
  function exerciseSessions(key){return state.workouts.filter(w=>w.sessionType!=="throws").slice().reverse().flatMap(workout=>{const entries=(workout.exercises||[]).filter(exercise=>(exercise.exerciseId||exercise.name)===key);const sets=entries.flatMap(exercise=>exercise.sets).filter(set=>number(set.reps)>0);if(!sets.length)return[];return[{date:workout.date,maxWeight:Math.max(0,...sets.map(set=>number(set.weight))),e1rm:Math.max(0,...sets.map(set=>e1rm(set.weight,set.reps))),volume:sets.reduce((sum,set)=>sum+number(set.weight)*number(set.reps),0),sets:sets.length,topSet:sets.slice().sort((a,b)=>e1rm(b.weight,b.reps)-e1rm(a.weight,a.reps))[0]}];});}
  function loadCalculatorExercises() {
    const excluded = /throws|mobility|recovery|conditioning/i;
    return state.exercises.filter(exercise => !excluded.test(`${exercise.category || ""}`)).sort((a, b) => a.name.localeCompare(b.name));
  }
  function loadCalculatorExercise() { return state.exercises.find(exercise => exercise.id === runtime.loadCalculator.exerciseId) || null; }
  function bestLoggedEstimateForExercise(exercise) {
    if (!exercise) return 0;
    const sessions = exerciseSessions(exercise.id);
    return sessions.length ? Math.max(...sessions.map(session => number(session.e1rm))) : 0;
  }
  function setLoadCalculatorExercise(exerciseId, preferSaved = true) {
    const exercise = state.exercises.find(item => item.id === exerciseId) || loadCalculatorExercises()[0] || null;
    runtime.loadCalculator.exerciseId = exercise?.id || "";
    const saved = strengthMaxValue(exercise);
    if (preferSaved || !runtime.loadCalculator.max) runtime.loadCalculator.max = saved ? String(Math.round(saved * 10) / 10) : "";
  }
  function renderLoadCalculator() {
    const select = $("#loadCalcExerciseSelect"); if (!select) return;
    const options = loadCalculatorExercises();
    if (!runtime.loadCalculator.exerciseId || !options.some(item => item.id === runtime.loadCalculator.exerciseId)) {
      const bench = options.find(item => item.name === "Bench Press");
      setLoadCalculatorExercise(bench?.id || options[0]?.id || "", true);
    }
    select.innerHTML = options.map(exercise => `<option value="${exercise.id}">${escapeHtml(exercise.name)}</option>`).join("");
    select.value = runtime.loadCalculator.exerciseId;
    $("#loadCalcUnitLabel").textContent = unitLabel();
    $("#loadCalcMaxInput").value = runtime.loadCalculator.max;
    $("#loadCalcRepsSelect").value = String(runtime.loadCalculator.reps || 5);
    updateLoadCalculator();
  }
  function updateLoadCalculator() {
    const resultNode = $("#loadCalcResult"), grid = $("#repLoadGrid"); if (!resultNode || !grid) return;
    const exercise = loadCalculatorExercise(), maxValue = number(runtime.loadCalculator.max), reps = number(runtime.loadCalculator.reps) || 5;
    const saved = strengthMaxEntry(exercise);
    $("#clearStrengthMaxButton").hidden = !saved;
    if (!exercise || maxValue <= 0) {
      resultNode.innerHTML = `<div class="load-calculator-empty">Enter a workout max to calculate the full rep chart.</div>`;
      grid.innerHTML = REP_MAX_TABLE.map(item => `<button class="rep-load-button ${item.reps === reps ? "active" : ""}" data-action="select-rep-max-reps" data-reps="${item.reps}"><strong>—</strong><span>${item.reps} reps · ${Math.round(item.percent * 100)}%</span><small>Enter max</small></button>`).join("");
      return;
    }
    const calculation = repMaxLoad(maxValue, reps, exercise);
    const readiness = readinessLoadModifier();
    const liveLoad = roundWeight(calculation.raw * (1 + readiness), calculation.step);
    const readinessPoints = Math.round(Math.abs(readiness * 100));
    const readinessText = readiness > 0 ? `+${readinessPoints}% readiness` : readiness < 0 ? `−${readinessPoints}% readiness` : "neutral readiness";
    resultNode.innerHTML = `<div class="load-result-primary"><span>Suggested working weight</span><strong>${calculation.plateWeight} ${unitLabel()}</strong><small>${Math.round(calculation.percent * 100)}% of ${maxValue} ${unitLabel()} for ${reps} reps</small></div><div class="load-result-stat"><span>Chart number</span><strong>${calculation.chartWeight} ${unitLabel()}</strong><small>Exact whole-number result from the supplied chart</small></div><div class="load-result-stat"><span>Live workout start</span><strong>${liveLoad} ${unitLabel()}</strong><small>${readinessText}; used by active suggestions</small></div>`;
    grid.innerHTML = REP_MAX_TABLE.map(item => { const load = repMaxLoad(maxValue, item.reps, exercise); return `<button class="rep-load-button ${item.reps === reps ? "active" : ""}" data-action="select-rep-max-reps" data-reps="${item.reps}"><strong>${load.plateWeight} ${unitLabel()}</strong><span>${item.reps} reps · ${Math.round(item.percent * 100)}%</span><small>Chart ${load.chartWeight}</small></button>`; }).join("");
  }
  function saveStrengthMax() {
    const exercise = loadCalculatorExercise(), maxValue = number(runtime.loadCalculator.max);
    if (!exercise) return toast("Choose an exercise.", "danger");
    if (maxValue <= 0) return toast("Enter a workout max greater than zero.", "danger");
    state.strengthMaxes[exercise.id] = { value: maxValue, unit: state.settings.unit, exerciseName: exercise.name, updatedAt: new Date().toISOString() };
    saveState(true); updateLoadCalculator(); if (runtime.workout?.sessionType === "lift") renderActiveExercises();
    toast(`${exercise.name} max saved at ${maxValue} ${unitLabel()}.`, "good");
  }
  function clearStrengthMax() {
    const exercise = loadCalculatorExercise(); if (!exercise || !state.strengthMaxes[exercise.id]) return;
    delete state.strengthMaxes[exercise.id]; saveState(true); updateLoadCalculator(); if (runtime.workout?.sessionType === "lift") renderActiveExercises();
    toast(`${exercise.name} saved max cleared.`);
  }
  function useHistoryMax() {
    const exercise = loadCalculatorExercise(), estimate = bestLoggedEstimateForExercise(exercise);
    if (!estimate) return toast("No completed weighted sets are logged for this exercise yet.", "danger");
    runtime.loadCalculator.max = String(Math.round(estimate)); $("#loadCalcMaxInput").value = runtime.loadCalculator.max; updateLoadCalculator();
    toast(`Using the best logged estimated 1RM: ${Math.round(estimate)} ${unitLabel()}.`, "good");
  }
  function openRepMaxForActiveExercise(exerciseId) {
    const active = findActiveExercise(exerciseId); if (!active) return;
    closeModal();
    setLoadCalculatorExercise(active.exerciseId, true);
    switchView("progress");
    setTimeout(() => $("#loadCalculatorCard")?.scrollIntoView({ behavior: "smooth", block: "start" }), 80);
  }

  function renderProgress(){renderLoadCalculator();const options=progressExerciseIds(),select=$("#progressExerciseSelect"),previous=select.value;select.innerHTML=options.length?options.map(item=>`<option value="${item.id}">${escapeHtml(item.name)}</option>`).join(""):`<option value="">No lift data yet</option>`;if(options.some(item=>item.id===previous))select.value=previous;renderProgressDetails();renderBodyWeightSummary();renderThrowProgress();}
  function renderProgressDetails(){const key=$("#progressExerciseSelect").value,sessions=exerciseSessions(key),cards=$("#progressMetricCards");if(!sessions.length){cards.innerHTML="";$("#progressSessionList").innerHTML=emptyBlock("No lift progress yet","Complete at least one weighted set.");renderProgressChart();return;}const bestWeight=Math.max(...sessions.map(s=>s.maxWeight)),bestE=Math.max(...sessions.map(s=>s.e1rm)),last=sessions.at(-1);cards.innerHTML=[[bestWeight,`Best ${unitLabel()}`],[Math.round(bestE),"Best estimated 1RM"],[last.sets,"Latest sets"]].map(([v,l])=>`<div class="metric-card"><strong>${v}</strong><span>${l}</span></div>`).join("");$("#progressSessionList").innerHTML=sessions.slice().reverse().slice(0,12).map(s=>`<div class="list-item"><div class="list-row"><strong>${formatDate(s.date)}</strong><span>${s.maxWeight} ${unitLabel()} · e1RM ${Math.round(s.e1rm)}</span></div></div>`).join("");renderProgressChart();}
  function canvasLine(canvas,points,label){if(!canvas)return;const rect=canvas.getBoundingClientRect(),ratio=devicePixelRatio||1,width=Math.max(300,rect.width||600),height=260;canvas.width=width*ratio;canvas.height=height*ratio;const ctx=canvas.getContext("2d");ctx.scale(ratio,ratio);ctx.clearRect(0,0,width,height);const style=getComputedStyle(document.documentElement),line=style.getPropertyValue("--line-strong"),accent=style.getPropertyValue("--accent"),text=style.getPropertyValue("--muted");ctx.strokeStyle=line;ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(42,15);ctx.lineTo(42,height-35);ctx.lineTo(width-12,height-35);ctx.stroke();if(!points.length){ctx.fillStyle=text;ctx.font="14px system-ui";ctx.fillText("No data yet",55,60);return;}const vals=points.map(p=>p.value),min=Math.min(...vals),max=Math.max(...vals),range=Math.max(1,max-min);ctx.strokeStyle=accent;ctx.lineWidth=3;ctx.beginPath();points.forEach((p,i)=>{const x=42+(i/Math.max(1,points.length-1))*(width-65),y=15+(1-(p.value-min)/range)*(height-60);if(i===0)ctx.moveTo(x,y);else ctx.lineTo(x,y);});ctx.stroke();ctx.fillStyle=text;ctx.font="12px system-ui";ctx.fillText(label,45,13);ctx.fillText(String(Math.round(max)),5,22);ctx.fillText(String(Math.round(min)),5,height-38);}
  function renderProgressChart(){const key=$("#progressExerciseSelect").value,sessions=exerciseSessions(key),metric=$("#chartMetricSelect").value||"e1rm",label=metric==="e1rm"?"Estimated 1RM":metric==="maxWeight"?"Top weight":"Session volume";$("#chartTitle").textContent=label;$("#chartSubtitle").textContent=sessions.length?`${sessions.length} logged session${sessions.length===1?"":"s"}`:"";canvasLine($("#progressChart"),sessions.map(s=>({value:s[metric]})),label);}
  function bodyWeightPoints(){return state.workouts.filter(w=>w.sessionType!=="throws"&&number(w.bodyWeight)>0).slice().reverse().map(w=>({date:w.date,value:number(w.bodyWeight)}));}
  function renderBodyWeightChart(){canvasLine($("#bodyWeightChart"),bodyWeightPoints(),`Bodyweight (${unitLabel()})`);}
  function renderBodyWeightSummary(){const points=bodyWeightPoints();$("#bodyWeightSummary").textContent=points.length?`${points.length} entries · latest ${points.at(-1).value} ${unitLabel()}`:"Bodyweight is optional and is only used for your private trend chart.";}
  function renderThrowProgress(){const practices=state.workouts.filter(w=>w.sessionType==="throws"),events=new Map();practices.forEach(p=>practiceAttempts(p,true).filter(a=>a.result==="clean"&&number(a.mark)>0).forEach(a=>{const key=`${p.implement||"Throws"}|${p.markUnit||""}`,old=events.get(key)||0;events.set(key,Math.max(old,number(a.mark)));}));$("#throwProgressContent").innerHTML=practices.length?`<div class="metric-grid"><div class="metric-card"><strong>${practices.length}</strong><span>Practices</span></div><div class="metric-card"><strong>${practices.reduce((s,p)=>s+completedThrows(p),0)}</strong><span>Throws logged</span></div><div class="metric-card"><strong>${events.size}</strong><span>Events with marks</span></div></div>${[...events.entries()].map(([key,best])=>{const[event,unit]=key.split("|");return `<div class="list-item"><div class="list-row"><strong>${escapeHtml(event)}</strong><span class="pr">Best ${best} ${escapeHtml(unit)}</span></div></div>`}).join("")}`:emptyBlock("No throws data yet","Complete a practice and enter marks to see event bests.");}

  function openGoalEditor(id=null){const goal=state.goals.find(item=>item.id===id)||{id:uid(),title:"",category:"Throw distance",current:"",target:"",unit:"",deadline:"",done:false};openModal("GOAL TRACKER",goal.title||"New goal",`<label>Goal<input id="goalTitle" value="${escapeHtml(goal.title)}" placeholder="Throw 50 meters"></label><div class="field-grid two"><label>Category<select id="goalCategory">${["Throw distance","Lift PR","Consistency","Bodyweight","School / life","Other"].map(c=>`<option ${c===goal.category?"selected":""}>${c}</option>`).join("")}</select></label><label>Deadline<input id="goalDeadline" type="date" value="${escapeHtml(goal.deadline||"")}"></label></div><div class="field-grid three"><label>Current<input id="goalCurrent" type="number" step="0.01" value="${escapeHtml(goal.current)}"></label><label>Target<input id="goalTarget" type="number" step="0.01" value="${escapeHtml(goal.target)}"></label><label>Unit<input id="goalUnit" value="${escapeHtml(goal.unit)}" placeholder="m, lb, sessions"></label></div><div class="modal-actions"><button class="button primary" data-action="save-goal" data-id="${goal.id}">Save goal</button><button class="button secondary" data-action="close-modal">Cancel</button>${id?`<button class="button danger-ghost" data-action="delete-goal" data-id="${goal.id}">Delete</button>`:""}</div>`);}
  function saveGoal(id) {
    const goal = {
      id: id || uid(),
      title: $("#goalTitle").value.trim(),
      category: $("#goalCategory").value,
      current: $("#goalCurrent").value,
      target: $("#goalTarget").value,
      unit: $("#goalUnit").value.trim(),
      deadline: $("#goalDeadline").value,
      done: false
    };
    if (!goal.title) return toast("Name the goal.", "danger");
    const index = state.goals.findIndex(existing => existing.id === id);
    if (index >= 0) {
      goal.done = Boolean(state.goals[index].done);
      state.goals[index] = goal;
    } else {
      state.goals.push(goal);
    }
    saveState(true);
    closeModal();
    renderCoach();
  }
  function deleteGoal(id){state.goals=state.goals.filter(g=>g.id!==id);saveState(true);closeModal();renderCoach();}
  function toggleGoal(id){const goal=state.goals.find(g=>g.id===id);if(goal){goal.done=!goal.done;saveState(true);renderGoals();}}
  function renderGoals(){const box=$("#goalList");if(!state.goals.length){box.innerHTML=emptyBlock("No goals yet","Add a lift, throws, consistency, or school-life goal.");return;}box.innerHTML=state.goals.map(goal=>{const current=number(goal.current),target=number(goal.target),percent=target?clamp(current/target*100,0,100):goal.done?100:0;return `<div class="goal-card ${goal.done?"complete":""}"><div class="list-row"><div class="grow"><span class="pill">${escapeHtml(goal.category)}</span><h3>${escapeHtml(goal.title)}</h3><p class="muted small">${target?`${current||0} / ${target} ${escapeHtml(goal.unit||"")}`:"Manual goal"}${goal.deadline?` · due ${formatDate(goal.deadline)}`:""}</p></div><button class="icon-button" data-action="edit-goal" data-id="${goal.id}">✎</button></div><div class="goal-progress"><span style="width:${percent}%"></span></div><button class="text-button" data-action="toggle-goal" data-id="${goal.id}">${goal.done?"Mark active":"Mark complete"}</button></div>`;}).join("");}

  function exportBackup(){const blob=new Blob([JSON.stringify(state,null,2)],{type:"application/json"});downloadBlob(blob,`liftlog-v11-backup-${localDate()}.json`);}
  function exportCSV(){const rows=[["Session Type","Session","Date","Exercise / Block","Set / Attempt","Weight","Reps","Difficulty / Quality","Mark","Result","Completed","Notes"]];state.workouts.forEach(session=>{if(session.sessionType==="throws"){session.blocks.forEach(block=>block.attempts.forEach((a,index)=>rows.push(["Throws",session.name,session.date,block.name,index+1,"","",a.quality,a.mark,a.result,a.done,session.notes||""])))}else{session.exercises.forEach(exercise=>exercise.sets.forEach((set,index)=>rows.push(["Lift",session.name,session.date,exercise.name,index+1,set.weight,set.reps,set.difficulty,"","",set.done,session.notes||""])))}});const csv=rows.map(row=>row.map(value=>`"${String(value??"").replaceAll('"','""')}"`).join(",")).join("\n");downloadBlob(new Blob([csv],{type:"text/csv"}),`liftlog-v11-${localDate()}.csv`);}
  function downloadBlob(blob,name){const url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),500);}
  function importBackup(file){const reader=new FileReader();reader.onload=()=>{try{state=normalizeState(JSON.parse(reader.result));saveState(true);closeModal();applyTheme();renderHome();toast("Backup imported.","good");}catch{toast("That backup file is not valid.","danger");}};reader.readAsText(file);}

  function resetPrepState() {
    clearInterval(runtime.prep.interval);
    runtime.prep = { kind: "warmup", programId: "", stepIndex: 0, duration: 0, remaining: 0, running: false, endAt: 0, interval: null, completed: false, sessionLinked: false, linkedSessionId: "" };
    updatePrepHeader();
  }

  function currentPrepProgram() {
    return findPrepProgram(runtime.prep.kind, runtime.prep.programId);
  }

  function currentPrepStep() {
    return currentPrepProgram()?.steps?.[runtime.prep.stepIndex] || null;
  }

  function closePrepDrawer() {
    const backdrop = $("#prepBackdrop");
    if (backdrop) backdrop.hidden = true;
    document.body.classList.remove("prep-open");
  }

  function showPrepDrawer() {
    const backdrop = $("#prepBackdrop");
    if (!backdrop) return;
    $("#timerDrawer").hidden = true;
    backdrop.hidden = false;
    document.body.classList.add("prep-open");
  }

  function updatePrepHeader() {
    const label = $("#prepHeaderText");
    const button = $("#prepHeaderButton");
    if (!label || !button) return;
    if (runtime.prep.running) label.textContent = formatDuration(runtime.prep.remaining);
    else if (runtime.workout && !runtime.workout.trainingStartedAt) label.textContent = runtime.workout.prepStatus === "completed" ? "READY" : "WARM";
    else if (runtime.prep.completed) label.textContent = "✓";
    else label.textContent = "";
    button.title = runtime.prep.running ? `${runtime.prep.kind === "warmup" ? "Warm-up" : "Cooldown"} · ${formatDuration(runtime.prep.remaining)}` : "Warm-up and cooldown";
  }

  function prepRecommendation(kind) {
    return kind === "cooldown" ? recommendCooldown() : recommendWarmup();
  }

  function openPrepLibrary(kind = "warmup") {
    clearInterval(runtime.prep.interval);
    runtime.prep.running = false;
    runtime.prep.kind = kind === "cooldown" ? "cooldown" : "warmup";
    runtime.prep.programId = "";
    runtime.prep.completed = false;
    showPrepDrawer();
    renderPrepLibrary();
    updatePrepHeader();
  }

  function openPrepHub() {
    if (runtime.prep.programId && (runtime.prep.running || runtime.prep.completed)) {
      showPrepDrawer();
      renderPrepActive();
      return;
    }
    if (runtime.workout && !runtime.workout.trainingStartedAt) {
      openRecommendedWarmup();
      return;
    }
    openPrepLibrary("warmup");
  }

  function openRecommendedWarmup() {
    const session = runtime.workout;
    const programId = session?.recommendedWarmupId || recommendWarmup(session);
    loadPrepProgram("warmup", programId, Boolean(session && !session.trainingStartedAt));
  }

  function openRecommendedCooldown() {
    const source = runtime.workout || runtime.lastCompletedSession;
    const programId = recommendCooldown(source);
    closeModal();
    loadPrepProgram("cooldown", programId, false, source?.id || "");
  }

  function loadPrepProgram(kind, programId, sessionLinked = false, linkedSessionId = "") {
    const program = findPrepProgram(kind, programId);
    if (!program) return openPrepLibrary(kind);
    clearInterval(runtime.prep.interval);
    const sourceId = linkedSessionId || (kind === "warmup" ? runtime.workout?.id : (runtime.workout?.id || runtime.lastCompletedSession?.id)) || "";
    runtime.prep = {
      kind,
      programId,
      stepIndex: 0,
      duration: number(program.steps[0]?.duration),
      remaining: number(program.steps[0]?.duration),
      running: false,
      endAt: 0,
      interval: null,
      completed: false,
      sessionLinked: Boolean(sessionLinked),
      linkedSessionId: sourceId
    };
    showPrepDrawer();
    renderPrepActive();
    updatePrepHeader();
  }

  function renderPrepTabs(kind) {
    return `<div class="prep-tabs" role="tablist" aria-label="Warm-up or cooldown">
      <button class="${kind === "warmup" ? "active" : ""}" data-action="prep-kind" data-kind="warmup" role="tab" aria-selected="${kind === "warmup"}">Warm-ups</button>
      <button class="${kind === "cooldown" ? "active" : ""}" data-action="prep-kind" data-kind="cooldown" role="tab" aria-selected="${kind === "cooldown"}">Cooldowns</button>
    </div>`;
  }

  function renderPrepLibrary() {
    const content = $("#prepContent");
    if (!content) return;
    const kind = runtime.prep.kind;
    const recommendedId = prepRecommendation(kind);
    const programs = prepPrograms(kind);
    const heading = kind === "warmup" ? "Choose your warm-up" : "Choose your cooldown";
    const subtext = kind === "warmup"
      ? "The recommended program is chosen from the lift or practice you opened. You can switch any time."
      : "Use a short mobility or stretching sequence after the session to bring the effort down.";
    content.innerHTML = `${renderPrepTabs(kind)}
      <div class="prep-library-heading">
        <div><p class="eyebrow">${kind === "warmup" ? "PREPARE TO MOVE" : "RECOVER AND RESET"}</p><h2>${heading}</h2><p class="muted">${subtext}</p></div>
      </div>
      <div class="prep-program-grid">
        ${programs.map(program => {
          const recommended = program.id === recommendedId;
          return `<button class="prep-program-card ${recommended ? "recommended" : ""}" data-action="prep-select" data-kind="${kind}" data-program-id="${program.id}">
            <div class="prep-program-top"><span class="prep-program-icon">${kind === "warmup" ? "⚡" : "↘"}</span>${recommended ? `<span class="pill">Recommended</span>` : ""}</div>
            <h3>${escapeHtml(program.title)}</h3>
            <p>${escapeHtml(program.description)}</p>
            <div class="prep-program-meta"><span>${formatDuration(prepProgramDuration(program))}</span><span>${program.steps.length} steps</span></div>
            <div class="pill-row">${(program.tags || []).map(tag => `<span class="pill">${escapeHtml(tag)}</span>`).join("")}</div>
          </button>`;
        }).join("")}
      </div>`;
  }

  function renderPrepActive() {
    const content = $("#prepContent");
    const program = currentPrepProgram();
    if (!content || !program) return renderPrepLibrary();
    if (runtime.prep.completed) return renderPrepComplete();
    const step = currentPrepStep();
    const nextSteps = program.steps.slice(runtime.prep.stepIndex + 1, runtime.prep.stepIndex + 4);
    content.innerHTML = `${renderPrepTabs(runtime.prep.kind)}
      <div class="prep-active-head">
        <button class="text-button" data-action="prep-library">← All programs</button>
        <span class="pill">${runtime.prep.kind === "warmup" ? "Warm-up" : "Cooldown"}</span>
      </div>
      <div class="prep-program-title">
        <p class="eyebrow">STEP ${runtime.prep.stepIndex + 1} OF ${program.steps.length}</p>
        <h2>${escapeHtml(program.title)}</h2>
      </div>
      <div class="prep-progress-track"><span id="prepOverallProgress"></span></div>
      <div class="prep-current-card">
        <div class="prep-timer-ring" id="prepTimerRing">
          <div><span id="prepTimerDisplay">${formatDuration(runtime.prep.remaining)}</span><small>${runtime.prep.kind === "warmup" ? "MOVE" : "HOLD"}</small></div>
        </div>
        <div class="prep-step-copy">
          <span class="prep-step-number">${String(runtime.prep.stepIndex + 1).padStart(2, "0")}</span>
          <h3>${escapeHtml(step?.name || "")}</h3>
          ${step?.dosage ? `<strong class="prep-dosage">${escapeHtml(step.dosage)}</strong>` : ""}
          <p>${escapeHtml(step?.cue || "")}</p>
        </div>
      </div>
      <div class="prep-main-controls">
        <button class="button secondary compact" data-action="prep-prev" ${runtime.prep.stepIndex === 0 ? "disabled" : ""}>Previous</button>
        <button class="button primary" data-action="prep-toggle" id="prepToggleButton">${runtime.prep.running ? "Pause" : "Start"}</button>
        <button class="button secondary compact" data-action="prep-next">${runtime.prep.stepIndex === program.steps.length - 1 ? "Finish" : "Next"}</button>
      </div>
      <div class="prep-secondary-controls">
        <button class="text-button" data-action="prep-restart-step">Restart step</button>
        <button class="text-button" data-action="prep-adjust" data-seconds="15">+15 sec</button>
      </div>
      ${nextSteps.length ? `<div class="prep-up-next"><p class="eyebrow">UP NEXT</p>${nextSteps.map((item, index) => `<div><span>${runtime.prep.stepIndex + index + 2}</span><strong>${escapeHtml(item.name)}</strong><small>${item.dosage ? escapeHtml(item.dosage) : formatDuration(item.duration)}</small></div>`).join("")}</div>` : ""}`;
    updatePrepTimerUI();
  }

  function renderPrepComplete() {
    const content = $("#prepContent");
    const program = currentPrepProgram();
    if (!content || !program) return;
    const isWarmup = runtime.prep.kind === "warmup";
    const sessionWaiting = isWarmup && runtime.prep.sessionLinked && runtime.workout && !runtime.workout.trainingStartedAt;
    content.innerHTML = `${renderPrepTabs(runtime.prep.kind)}
      <div class="prep-complete-card">
        <div class="prep-complete-mark">✓</div>
        <p class="eyebrow">${isWarmup ? "WARM-UP COMPLETE" : "COOLDOWN COMPLETE"}</p>
        <h2>${escapeHtml(program.title)}</h2>
        <p class="muted">${sessionWaiting ? `You are ready. The ${runtime.workout.sessionType === "throws" ? "practice" : "lift"} clock has not started yet.` : "Sequence completed and saved."}</p>
        <div class="prep-complete-actions">
          ${sessionWaiting ? `<button class="button primary large" data-action="prep-start-session">Start ${runtime.workout.sessionType === "throws" ? "practice" : "lift"}</button>` : `<button class="button primary" data-action="prep-done">Done</button>`}
          <button class="button secondary" data-action="prep-restart-program">Repeat program</button>
          <button class="button secondary" data-action="prep-library">Choose another</button>
        </div>
      </div>`;
    updatePrepHeader();
    renderSessionPrepBanner();
  }

  function updatePrepTimerUI() {
    const program = currentPrepProgram();
    const step = currentPrepStep();
    const ring = $("#prepTimerRing");
    const display = $("#prepTimerDisplay");
    const toggle = $("#prepToggleButton");
    const overall = $("#prepOverallProgress");
    if (display) display.textContent = formatDuration(runtime.prep.remaining);
    if (toggle) toggle.textContent = runtime.prep.running ? "Pause" : "Start";
    const stepPercent = runtime.prep.duration ? clamp(runtime.prep.remaining / runtime.prep.duration * 100, 0, 100) : 0;
    if (ring) ring.style.setProperty("--prep-progress", `${stepPercent}%`);
    if (overall && program) {
      const completedBefore = program.steps.slice(0, runtime.prep.stepIndex).reduce((sum, item) => sum + number(item.duration), 0);
      const currentElapsed = Math.max(0, number(step?.duration) - runtime.prep.remaining);
      const percent = prepProgramDuration(program) ? clamp((completedBefore + currentElapsed) / prepProgramDuration(program) * 100, 0, 100) : 0;
      overall.style.width = `${percent}%`;
    }
    updatePrepHeader();
  }

  function setPrepStep(index, keepRunning = false) {
    const program = currentPrepProgram();
    if (!program) return;
    if (index >= program.steps.length) return completePrepProgram();
    runtime.prep.stepIndex = clamp(index, 0, program.steps.length - 1);
    runtime.prep.duration = number(program.steps[runtime.prep.stepIndex].duration);
    runtime.prep.remaining = runtime.prep.duration;
    runtime.prep.running = Boolean(keepRunning);
    runtime.prep.endAt = runtime.prep.running ? Date.now() + runtime.prep.remaining * 1000 : 0;
    renderPrepActive();
    if (runtime.prep.running) runPrepTimerInterval();
  }

  function changePrepStep(direction) {
    const keepRunning = runtime.prep.running;
    navigator.vibrate?.(45);
    setPrepStep(runtime.prep.stepIndex + direction, keepRunning);
  }

  function togglePrepTimer() {
    if (!currentPrepProgram()) return;
    if (runtime.prep.remaining <= 0) return changePrepStep(1);
    runtime.prep.running = !runtime.prep.running;
    if (runtime.prep.running) {
      runtime.prep.endAt = Date.now() + runtime.prep.remaining * 1000;
      runPrepTimerInterval();
    } else {
      clearInterval(runtime.prep.interval);
    }
    updatePrepTimerUI();
  }

  function runPrepTimerInterval() {
    clearInterval(runtime.prep.interval);
    runtime.prep.interval = setInterval(() => {
      if (!runtime.prep.running) return;
      runtime.prep.remaining = Math.max(0, Math.ceil((runtime.prep.endAt - Date.now()) / 1000));
      if (runtime.prep.remaining <= 0) {
        const program = currentPrepProgram();
        if (!program) return resetPrepState();
        navigator.vibrate?.(70);
        if (runtime.prep.stepIndex >= program.steps.length - 1) {
          completePrepProgram();
          return;
        }
        setPrepStep(runtime.prep.stepIndex + 1, true);
        return;
      }
      updatePrepTimerUI();
    }, 250);
  }

  function adjustPrepTimer(seconds) {
    runtime.prep.remaining = clamp(runtime.prep.remaining + number(seconds), 0, 900);
    runtime.prep.duration = Math.max(runtime.prep.duration, runtime.prep.remaining);
    if (runtime.prep.running) runtime.prep.endAt = Date.now() + runtime.prep.remaining * 1000;
    updatePrepTimerUI();
  }

  function restartPrepStep() {
    setPrepStep(runtime.prep.stepIndex, false);
  }

  function restartPrepProgram() {
    setPrepStep(0, false);
    runtime.prep.completed = false;
    renderPrepActive();
  }

  function markCooldownComplete(sessionId, programId) {
    if (!sessionId) return;
    if (runtime.workout?.id === sessionId) {
      runtime.workout.cooldownProgramId = programId;
      runtime.workout.cooldownCompletedAt = new Date().toISOString();
      autosaveSession();
      return;
    }
    const saved = state.workouts.find(session => session.id === sessionId);
    if (saved) {
      saved.cooldownProgramId = programId;
      saved.cooldownCompletedAt = new Date().toISOString();
      saveState(true);
    }
  }

  function completePrepProgram() {
    const program = currentPrepProgram();
    if (!program) return;
    clearInterval(runtime.prep.interval);
    runtime.prep.running = false;
    runtime.prep.remaining = 0;
    runtime.prep.completed = true;
    navigator.vibrate?.([90, 70, 90]);
    if (runtime.prep.kind === "warmup" && runtime.prep.linkedSessionId && runtime.workout?.id === runtime.prep.linkedSessionId) {
      runtime.workout.warmupProgramId = program.id;
      runtime.workout.warmupCompletedAt = new Date().toISOString();
      runtime.workout.prepStatus = "completed";
      autosaveSession();
    }
    if (runtime.prep.kind === "cooldown") markCooldownComplete(runtime.prep.linkedSessionId, program.id);
    renderPrepComplete();
    toast(`${runtime.prep.kind === "warmup" ? "Warm-up" : "Cooldown"} complete.`, "good");
  }

  function openSettings(){openModal("SETTINGS",`LiftLog V${APP_VERSION}`,`<div class="field-grid two"><label>Weight unit<select id="settingsUnit"><option value="lb" ${state.settings.unit==="lb"?"selected":""}>Pounds</option><option value="kg" ${state.settings.unit==="kg"?"selected":""}>Kilograms</option></select></label><label>Theme<select id="settingsTheme"><option value="system" ${state.settings.theme==="system"?"selected":""}>System</option><option value="dark" ${state.settings.theme==="dark"?"selected":""}>LiftLog Dark</option><option value="light" ${state.settings.theme==="light"?"selected":""}>LiftLog Light</option><option value="bears" ${state.settings.theme==="bears"?"selected":""}>Bears — Navy & Orange</option><option value="valpo" ${state.settings.theme==="valpo"?"selected":""}>Valparaiso — Brown & Gold</option></select></label></div><label>Default rest seconds<input id="settingsRest" type="number" min="0" max="900" value="${state.settings.defaultRestSeconds}"></label><label class="check-line"><input id="settingsAutoRest" type="checkbox" ${state.settings.autoStartRest?"checked":""}> Auto-start rest timer when a set is checked</label><label class="check-line"><input id="settingsAutoWarmup" type="checkbox" ${state.settings.autoShowWarmup!==false?"checked":""}> Automatically open the recommended warm-up before a new lift or practice</label><label class="check-line"><input id="settingsDifficulty" type="checkbox" ${state.settings.difficultyTracking?"checked":""}> Track Easy / Medium / Heavy / Struggle / Fail</label><label class="check-line"><input id="settingsAutoWeight" type="checkbox" ${state.settings.autoWeightSuggestions?"checked":""}> Auto-fill suggested weight for the next set</label><div class="warning-box"><strong>Warm-up timing</strong><p>The workout or practice clock begins only after you finish or skip the warm-up and tap Start.</p></div><div class="warning-box"><strong>Difficulty guide</strong><p><b>Easy:</b> several clean reps left. <b>Medium:</b> solid work. <b>Heavy:</b> hard but controlled. <b>Struggle:</b> form or speed nearly broke down. <b>Fail:</b> a rep was missed.</p></div><div class="menu-list"><button class="button primary" data-action="export-json">Export full backup</button><label class="button secondary file-button">Import backup<input id="importBackupInput" type="file" accept=".json,application/json"></label><button class="button secondary" data-action="export-csv">Export CSV</button><button class="button danger-ghost" data-action="reset-data">Erase all data</button></div><div class="modal-actions"><button class="button primary" data-action="save-settings">Save settings</button><button class="button secondary" data-action="close-modal">Close</button></div>`);$("#importBackupInput")?.addEventListener("change",e=>{if(e.target.files[0])importBackup(e.target.files[0]);});}
  function saveSettings(){const previousUnit=state.settings.unit,newUnit=$("#settingsUnit").value;if(previousUnit!==newUnit&&number(runtime.loadCalculator.max)>0)runtime.loadCalculator.max=String(Math.round(convertWeightUnit(runtime.loadCalculator.max,previousUnit,newUnit)*10)/10);state.settings.unit=newUnit;state.settings.theme=$("#settingsTheme").value;state.settings.defaultRestSeconds=clamp(number($("#settingsRest").value),0,900);state.settings.autoStartRest=$("#settingsAutoRest").checked;state.settings.autoShowWarmup=$("#settingsAutoWarmup").checked;state.settings.difficultyTracking=$("#settingsDifficulty").checked;state.settings.autoWeightSuggestions=$("#settingsAutoWeight").checked;saveState(true);applyTheme();closeModal();renderTrain();renderHome();if(runtime.view==="progress")renderProgress();}
  function resetData(){openConfirmModal("Erase all LiftLog data?","This deletes workouts, practices, readiness logs, goals, custom plans, and settings from this device.",()=>{localStorage.removeItem(APP_KEY);state=initialState();runtime.workout=null;runtime.lastCompletedSession=null;resetPrepState();saveState(true);closeModal();closePrepDrawer();applyTheme();switchView("home");},"Erase everything");}

  function startRestTimer(seconds){const duration=clamp(number(seconds)||state.settings.defaultRestSeconds,0,3600);runtime.timer.duration=duration;runtime.timer.remaining=duration;runtime.timer.running=true;runtime.timer.endAt=Date.now()+duration*1000;runTimerInterval();closePrepDrawer();$("#timerDrawer").hidden=false;updateTimerUI();}
  function runTimerInterval(){clearInterval(runtime.timer.interval);runtime.timer.interval=setInterval(()=>{if(!runtime.timer.running)return;runtime.timer.remaining=Math.max(0,Math.ceil((runtime.timer.endAt-Date.now())/1000));if(runtime.timer.remaining<=0){runtime.timer.running=false;clearInterval(runtime.timer.interval);navigator.vibrate?.([150,100,150]);toast("Rest complete.","good");}updateTimerUI();},250);}
  function updateTimerUI(){const timer=runtime.timer;$("#timerDisplay").textContent=formatDuration(timer.remaining);$("#timerToggleButton").textContent=timer.running?"Pause":timer.remaining?"Start":"Reset";const percent=timer.duration?clamp(timer.remaining/timer.duration*100,0,100):0;$("#timerRing").style.setProperty("--timer-progress",`${percent}%`);$("#timerHeaderText").textContent=timer.running?formatDuration(timer.remaining):"";}
  function toggleTimer(){if(runtime.timer.remaining<=0){runtime.timer.remaining=runtime.timer.duration||state.settings.defaultRestSeconds;updateTimerUI();return;}runtime.timer.running=!runtime.timer.running;if(runtime.timer.running){runtime.timer.endAt=Date.now()+runtime.timer.remaining*1000;runTimerInterval();}updateTimerUI();}
  function adjustTimer(delta){runtime.timer.remaining=clamp(runtime.timer.remaining+delta,0,3600);runtime.timer.duration=Math.max(runtime.timer.duration,runtime.timer.remaining);if(runtime.timer.running)runtime.timer.endAt=Date.now()+runtime.timer.remaining*1000;updateTimerUI();}
  function setExerciseRest(id){const exercise=findActiveExercise(id);if(!exercise)return;openModal("REST TIMER",exercise.name,`<label>Rest seconds<input id="exerciseRestInput" type="number" min="0" max="900" step="15" value="${exercise.restSeconds}"></label><div class="timer-presets"><button data-rest-value="60">1:00</button><button data-rest-value="90">1:30</button><button data-rest-value="120">2:00</button><button data-rest-value="180">3:00</button></div><div class="modal-actions"><button class="button primary" data-action="save-exercise-rest" data-id="${id}">Save</button><button class="button secondary" data-action="close-modal">Cancel</button></div>`);}

  function handleAction(button){const action=button.dataset.action,id=button.dataset.id;const actions={
    "start-blank":startBlankWorkout,"start-blank-practice":startBlankPractice,"start-week-plan":()=>startWeekPlan(button.dataset.dayIndex),"open-plans":()=>switchView("plans"),"open-history":()=>switchView("history"),"open-coach":()=>switchView("coach"),"resume-draft":resumeDraft,
    "save-readiness":saveReadiness,"start-recommended":startRecommended,"plan-homework":()=>markPlan("homework"),"plan-missed":()=>markPlan("missed"),"open-schedule-builder":openScheduleBuilder,"save-week-schedule":saveWeekSchedule,"reset-construction-schedule":resetConstructionSchedule,
    "open-warmup":openRecommendedWarmup,"open-cooldown":openRecommendedCooldown,"start-cooldown-recommended":openRecommendedCooldown,
    "prep-kind":()=>openPrepLibrary(button.dataset.kind),"prep-select":()=>loadPrepProgram(button.dataset.kind,button.dataset.programId,button.dataset.kind==="warmup"&&Boolean(runtime.workout&&!runtime.workout.trainingStartedAt)),
    "prep-library":()=>openPrepLibrary(runtime.prep.kind),"prep-toggle":togglePrepTimer,"prep-next":()=>changePrepStep(1),"prep-prev":()=>changePrepStep(-1),"prep-restart-step":restartPrepStep,"prep-restart-program":restartPrepProgram,"prep-adjust":()=>adjustPrepTimer(button.dataset.seconds),
    "prep-start-session":()=>beginTrainingSession(false),"prep-skip-session":()=>beginTrainingSession(true),"prep-done":()=>{closePrepDrawer();resetPrepState();},
    "open-exercise-picker":()=>openExercisePicker("workout"),"finish-workout":finishWorkout,"finish-practice":finishPractice,"save-draft":saveDraftAction,"discard-workout":discardWorkout,"close-modal":closeModal,"confirm-modal":()=>{const cb=window.__liftlogConfirm;window.__liftlogConfirm=null;cb?.();},
    "add-set":()=>addSet(button.dataset.exerciseId),"remove-last-set":()=>removeLastSet(button.dataset.exerciseId),"toggle-set":()=>toggleSet(button.dataset.exerciseId,button.dataset.setId),"apply-suggested-weight":()=>applySuggestedWeight(button.dataset.exerciseId,button.dataset.weight),"cycle-substitute":()=>cycleExerciseSubstitute(button.dataset.exerciseId),
    "exercise-menu":()=>openExerciseMenu(button.dataset.exerciseId),"open-rep-max":()=>openRepMaxForActiveExercise(id),"move-exercise-up":()=>moveExercise(id,-1),"move-exercise-down":()=>moveExercise(id,1),"duplicate-exercise":()=>{const source=findActiveExercise(id);if(!source)return;const copy=clone(source);copy.id=uid();copy.sets=copy.sets.map(set=>({...set,id:uid(),done:false}));runtime.workout.exercises.splice(runtime.workout.exercises.findIndex(item=>item.id===id)+1,0,copy);autosaveSession();closeModal();renderActiveExercises();},"remove-exercise":()=>removeExercise(id),"set-rest-time":()=>setExerciseRest(id),"save-exercise-rest":()=>{const ex=findActiveExercise(id);if(!ex)return;ex.restSeconds=clamp(number($("#exerciseRestInput").value),0,900);autosaveSession();closeModal();renderActiveExercises();},
    "add-attempt":()=>addAttempt(button.dataset.blockId),"remove-attempt":()=>removeAttempt(button.dataset.blockId),"toggle-attempt":()=>toggleAttempt(button.dataset.blockId,button.dataset.attemptId),"add-throw-block":addThrowBlock,"save-throw-block":saveThrowBlock,"remove-throw-block":()=>removeThrowBlock(button.dataset.blockId),
    "new-template":chooseTemplateType,"new-lift-template":()=>{runtime.templateDraft={id:uid(),sessionType:"lift",name:"",category:"Custom",description:"",duration:60,exercises:[]};renderLiftTemplateEditor();},"new-throw-template":()=>{runtime.templateDraft={id:uid(),sessionType:"throws",name:"",category:"Throws",description:"",duration:60,implement:"Discus",venue:"outdoor",blocks:[throwBlock("Power throws","Discus",4,8,"")]};renderThrowTemplateEditor();},"edit-template":()=>openTemplateEditor(id),"start-template":()=>startTemplate(id),"duplicate-template":()=>duplicateTemplate(id),"delete-template":()=>deleteTemplate(id),"template-add-exercise":()=>openExercisePicker("template"),"template-add-block":()=>{runtime.templateDraft.blocks.push(throwBlock("New block",runtime.templateDraft.implement||"Mixed",4,8,""));renderThrowTemplateEditor();},"template-remove-block":()=>{runtime.templateDraft.blocks=runtime.templateDraft.blocks.filter(b=>b.id!==id);renderThrowTemplateEditor();},"save-template":saveTemplate,"template-move-up":()=>moveTemplateExercise(id,-1),"template-move-down":()=>moveTemplateExercise(id,1),"template-remove-exercise":()=>{runtime.templateDraft.exercises=runtime.templateDraft.exercises.filter(item=>item.id!==id);renderLiftTemplateEditor();},
    "picker-category":()=>{runtime.exercisePickerCategory=button.dataset.category;updateExercisePickerResults();},"pick-exercise":()=>chooseExercise(id),"new-custom-exercise":openCustomExerciseForm,"save-custom-exercise":saveCustomExercise,
    "view-workout":()=>viewWorkout(id),"repeat-workout":()=>repeatWorkout(id),"delete-workout":()=>deleteWorkout(id),"select-rep-max-reps":()=>{runtime.loadCalculator.reps=number(button.dataset.reps)||5;$("#loadCalcRepsSelect").value=String(runtime.loadCalculator.reps);updateLoadCalculator();},"save-strength-max":saveStrengthMax,"clear-strength-max":clearStrengthMax,"use-history-max":useHistoryMax,"new-goal":()=>openGoalEditor(),"edit-goal":()=>openGoalEditor(id),"save-goal":()=>saveGoal(id),"delete-goal":()=>deleteGoal(id),"toggle-goal":()=>toggleGoal(id),
    "export-json":exportBackup,"export-csv":exportCSV,"save-settings":saveSettings,"reset-data":resetData
  };actions[action]?.();}

  function bindEvents(){
    $$(".nav-item").forEach(button=>button.addEventListener("click",()=>switchView(button.dataset.nav)));$("#settingsButton").addEventListener("click",openSettings);$("#closeModalButton").addEventListener("click",closeModal);$("#modalBackdrop").addEventListener("click",event=>{if(event.target===$("#modalBackdrop"))closeModal();});$("#prepBackdrop").addEventListener("click",event=>{if(event.target===$("#prepBackdrop"))closePrepDrawer();});document.addEventListener("keydown",event=>{if(event.key!=="Escape")return;if(!$("#prepBackdrop").hidden)closePrepDrawer();else if(!$("#modalBackdrop").hidden)closeModal();});
    document.addEventListener("click",event=>{const actionButton=event.target.closest("[data-action]");if(actionButton)handleAction(actionButton);const preset=event.target.closest("[data-timer-preset]");if(preset)startRestTimer(number(preset.dataset.timerPreset));const timerAdd=event.target.closest("[data-timer-add]");if(timerAdd)adjustTimer(number(timerAdd.dataset.timerAdd));const restValue=event.target.closest("[data-rest-value]");if(restValue&&$("#exerciseRestInput"))$("#exerciseRestInput").value=restValue.dataset.restValue;});
    $("#prepHeaderButton").addEventListener("click",openPrepHub);$("#closePrepButton").addEventListener("click",closePrepDrawer);
    $("#timerHeaderButton").addEventListener("click",()=>{closePrepDrawer();$("#timerDrawer").hidden=false;updateTimerUI();});$("#closeTimerButton").addEventListener("click",()=>{$("#timerDrawer").hidden=true;});$("#timerToggleButton").addEventListener("click",toggleTimer);
    const liftFields={workoutNameInput:"name",workoutDateInput:"date",workoutStartInput:"startTime",bodyWeightInput:"bodyWeight",sleepInput:"sleep",energyInput:"energy",sorenessInput:"soreness",workoutNotesInput:"notes"};Object.entries(liftFields).forEach(([id,field])=>$("#"+id).addEventListener("input",event=>{if(runtime.workout?.sessionType!=="lift")return;runtime.workout[field]=event.target.value;autosaveSession();}));
    const practiceFields={practiceNameInput:"name",practiceDateInput:"date",practiceStartInput:"startTime",practiceImplementInput:"implement",practiceVenueInput:"venue",practiceMarkUnitInput:"markUnit",practiceConditionsInput:"conditions",practiceNotesInput:"notes"};Object.entries(practiceFields).forEach(([id,field])=>$("#"+id).addEventListener("input",event=>{if(runtime.workout?.sessionType!=="throws")return;runtime.workout[field]=event.target.value;autosaveSession();if(field==="markUnit")renderThrowBlocks();}));
    $("#activeExerciseList").addEventListener("input",event=>{const t=event.target;if(t.dataset.setField){const set=findActiveExercise(t.dataset.exerciseId)?.sets.find(item=>item.id===t.dataset.setId);if(set){set[t.dataset.setField]=t.value;autosaveSession();}}else if(t.dataset.exerciseField){const ex=findActiveExercise(t.dataset.exerciseId);if(ex){ex[t.dataset.exerciseField]=t.value;autosaveSession();}}});
    $("#activeExerciseList").addEventListener("change",event=>{const t=event.target;if(t.dataset.setField){const set=findActiveExercise(t.dataset.exerciseId)?.sets.find(item=>item.id===t.dataset.setId);if(set){set[t.dataset.setField]=t.value;autosaveSession();}}});
    $("#throwBlockList").addEventListener("input",event=>{const t=event.target;if(t.dataset.attemptField){const attempt=findThrowBlock(t.dataset.blockId)?.attempts.find(item=>item.id===t.dataset.attemptId);if(attempt){attempt[t.dataset.attemptField]=t.value;autosaveSession();}}});
    $("#throwBlockList").addEventListener("change",event=>{const t=event.target;if(t.dataset.attemptField){const attempt=findThrowBlock(t.dataset.blockId)?.attempts.find(item=>item.id===t.dataset.attemptId);if(attempt){attempt[t.dataset.attemptField]=t.value;autosaveSession();}}});
    const syncTemplateField=event=>{const t=event.target;if(t.dataset.templateField&&runtime.templateDraft){const item=runtime.templateDraft.exercises.find(e=>e.id===t.dataset.templateId);if(item)item[t.dataset.templateField]=t.dataset.templateField==="substitutes"?parseSubstituteNames(t.value):t.value;}if(t.dataset.blockTemplateField&&runtime.templateDraft){const block=runtime.templateDraft.blocks.find(b=>b.id===t.dataset.blockTemplateId);if(block)block[t.dataset.blockTemplateField]=t.value;}if(t.id==="templateNameInput"&&runtime.templateDraft)runtime.templateDraft.name=t.value;if(t.id==="templateDescriptionInput"&&runtime.templateDraft)runtime.templateDraft.description=t.value;};
    $("#modalContent").addEventListener("input",syncTemplateField);$("#modalContent").addEventListener("change",syncTemplateField);
    $("#planSearchInput").addEventListener("input",event=>{runtime.planSearchQuery=event.target.value;renderTemplates();});$("#planCategoryFilter").addEventListener("change",event=>{runtime.planCategory=event.target.value;renderTemplates();});$("#clearPlanSearchButton").addEventListener("click",()=>{runtime.planSearchQuery="";runtime.planCategory="All";$("#planSearchInput").value="";renderTemplates();$("#planSearchInput").focus({preventScroll:true});});
    $("#historySearchInput").addEventListener("input",renderHistory);$("#historyMonthFilter").addEventListener("change",renderHistory);$("#loadCalcExerciseSelect").addEventListener("change",event=>{setLoadCalculatorExercise(event.target.value,true);$("#loadCalcMaxInput").value=runtime.loadCalculator.max;updateLoadCalculator();});$("#loadCalcMaxInput").addEventListener("input",event=>{runtime.loadCalculator.max=event.target.value;updateLoadCalculator();});$("#loadCalcRepsSelect").addEventListener("change",event=>{runtime.loadCalculator.reps=number(event.target.value)||5;updateLoadCalculator();});$("#progressExerciseSelect").addEventListener("change",renderProgressDetails);$("#chartMetricSelect").addEventListener("change",renderProgressChart);$("#trainingModeSelect").addEventListener("change",setTrainingMode);$("#venueModeSelect").addEventListener("change",setTrainingMode);$("#customScheduleToggle").addEventListener("change",toggleCustomSchedule);
    window.addEventListener("resize",()=>{if(runtime.view==="progress"){clearTimeout(window.__liftlogResize);window.__liftlogResize=setTimeout(()=>{renderProgressChart();renderBodyWeightChart();},120);}});matchMedia("(prefers-color-scheme: dark)").addEventListener?.("change",()=>{if(state.settings.theme==="system")applyTheme();});window.addEventListener("beforeunload",()=>{if(runtime.workout){state.draft=runtime.workout;saveState(true);}});
  }
  function registerServiceWorker(){if("serviceWorker"in navigator&&location.protocol.startsWith("http"))window.addEventListener("load",()=>navigator.serviceWorker.register("./sw.js").catch(error=>console.warn(error)));}
  function init(){applyTheme();bindEvents();renderHome();renderTemplates();renderHistory();updateTimerUI();updatePrepHeader();registerServiceWorker();if(migrationOccurred)setTimeout(()=>toast("Your earlier LiftLog data was imported automatically.","good",5000),500);}
  init();
})();
