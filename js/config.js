// Fixed app data: storage keys, options, the 14 muscles and the exercise library.

export const STORAGE = {
  workouts: 'simpleWorkoutLog_v1',
  settings: 'simpleWorkoutLog_settings_v1',
  draft: 'simpleWorkoutLog_draft_v1',
  ui: 'simpleWorkoutLog_ui_v1',
};

export const FORMULAS = ['epley', 'brzycki', 'lander'];
export const UNITS = ['lbs', 'kg'];
// theme → browser bar color. New themes also need a block in css/themes.css
// and an option in the Theme menu (index.html).
export const THEMES = {
  default: '#0b1112', amoled: '#000000', light: '#f2f6f6',
  desktop: '#000080', aerobics: '#fff4d6', lcd: '#9bbc0f', chrome: '#1d2228',
};
export const LBS_PER_KG = 2.20462262;
export const SECONDARY_WEIGHT = 0.5;      // fractional set counting (Pelland et al., 2026)
export const SESSION_REGRESSION = 0.025;  // a 2.5% drop in best estimated 1RM counts as a dip

// [id, label, region]. The region is only used to title history days.
export const MUSCLES = [
  ['chest', 'Chest', 'Chest'],
  ['fdelt', 'Front delts', 'Shoulders'],
  ['sdelt', 'Side delts', 'Shoulders'],
  ['rdelt', 'Rear delts', 'Shoulders'],
  ['lats', 'Lats', 'Back'],
  ['uback', 'Upper back', 'Back'],
  ['biceps', 'Biceps', 'Arms'],
  ['triceps', 'Triceps', 'Arms'],
  ['forearms', 'Forearms', 'Arms'],
  ['abs', 'Abs', 'Abs'],
  ['quads', 'Quads', 'Legs'],
  ['hams', 'Hamstrings', 'Legs'],
  ['glutes', 'Glutes', 'Legs'],
  ['calves', 'Calves', 'Legs'],
];
export const MUSCLE_IDS = MUSCLES.map(([id]) => id);
const muscleInfo = new Map(MUSCLES.map(([id, label, region]) => [id, { label, region }]));
export const muscleLabel = id => muscleInfo.get(id)?.label ?? id;
export const muscleRegion = id => muscleInfo.get(id)?.region ?? '';

// Built-in exercise library: [names (first is the display name, the rest are
// aliases), primary muscles, secondary muscles, ExRx.net page under EXRX_BASE].
// Entries without a page link to an ExRx site search instead.
export const EXRX_BASE = 'https://exrx.net/WeightExercises/';
export const LIBRARY = [
  // Chest
  [['Bench Press', 'Barbell Bench Press', 'Flat Bench Press', 'Flat Bench'], ['chest'], ['fdelt', 'triceps'], 'PectoralSternal/BBBenchPress'],
  [['Incline Bench Press', 'Incline Barbell Press'], ['chest'], ['fdelt', 'triceps'], 'PectoralClavicular/BBInclineBenchPress'],
  [['Decline Bench Press'], ['chest'], ['triceps'], 'PectoralSternal/BBDeclineBenchPress'],
  [['Dumbbell Bench Press', 'DB Bench Press'], ['chest'], ['fdelt', 'triceps'], 'PectoralSternal/DBBenchPress'],
  [['Incline Dumbbell Press', 'Incline DB Press'], ['chest'], ['fdelt', 'triceps'], 'PectoralClavicular/DBInclineBenchPress'],
  [['Machine Chest Press', 'Chest Press'], ['chest'], ['fdelt', 'triceps'], 'PectoralSternal/LVChestPress'],
  [['Push-Up', 'Pushup', 'Push Up'], ['chest'], ['fdelt', 'triceps'], 'PectoralSternal/BWPushup'],
  [['Dips', 'Dip', 'Chest Dip'], ['chest', 'triceps'], ['fdelt'], 'PectoralSternal/BWChestDip'],
  [['Cable Fly', 'Cable Crossover', 'Dumbbell Fly', 'Chest Fly'], ['chest'], ['fdelt'], 'PectoralSternal/CBStandingFly'],
  [['Pec Deck', 'Machine Fly'], ['chest'], ['fdelt'], 'PectoralSternal/LVPecDeckFly'],
  // Shoulders
  [['Overhead Press', 'OHP', 'Military Press', 'Standing Press', 'Barbell Overhead Press'], ['fdelt'], ['sdelt', 'triceps'], 'DeltoidAnterior/BBMilitaryPress'],
  [['Dumbbell Shoulder Press', 'Seated Dumbbell Press', 'DB Shoulder Press', 'Shoulder Press'], ['fdelt'], ['sdelt', 'triceps'], 'DeltoidAnterior/DBShoulderPress'],
  [['Arnold Press'], ['fdelt'], ['sdelt', 'triceps'], 'DeltoidAnterior/DBArnoldPress'],
  [['Lateral Raise', 'Dumbbell Lateral Raise', 'Side Raise', 'Cable Lateral Raise'], ['sdelt'], [], 'DeltoidLateral/DBLateralRaise'],
  [['Front Raise'], ['fdelt'], [], 'DeltoidAnterior/DBFrontRaise'],
  [['Upright Row'], ['sdelt'], ['uback'], 'DeltoidLateral/DBUprightRow'],
  [['Rear Delt Fly', 'Reverse Fly', 'Reverse Pec Deck'], ['rdelt'], ['uback'], 'DeltoidPosterior/DBRearLateralRaise'],
  [['Face Pull'], ['rdelt'], ['uback']],
  // Back
  [['Pull-Up', 'Pullup', 'Pull Up'], ['lats'], ['biceps', 'uback'], 'LatissimusDorsi/BWPullup'],
  [['Chin-Up', 'Chinup', 'Chin Up'], ['lats'], ['biceps', 'uback'], 'LatissimusDorsi/BWUnderhandChinup'],
  [['Lat Pulldown', 'Lat Pull Down', 'Pulldown'], ['lats'], ['biceps', 'uback'], 'LatissimusDorsi/CBFrontPulldown'],
  [['Straight-Arm Pulldown', 'Straight Arm Pulldown'], ['lats'], [], 'LatissimusDorsi/CBBentoverPullover'],
  [['Barbell Row', 'Bent-Over Row', 'Bent Over Row', 'Pendlay Row'], ['uback', 'lats'], ['rdelt', 'biceps'], 'BackGeneral/BBBentOverRow'],
  [['Dumbbell Row', 'One-Arm Dumbbell Row', 'DB Row'], ['lats', 'uback'], ['rdelt', 'biceps'], 'BackGeneral/DBBentOverRow'],
  [['Seated Cable Row', 'Cable Row'], ['uback', 'lats'], ['rdelt', 'biceps'], 'BackGeneral/CBSeatedRow'],
  [['Chest-Supported Row', 'T-Bar Row', 'Machine Row'], ['uback', 'lats'], ['rdelt', 'biceps'], 'BackGeneral/LVTBarRow'],
  [['Shrug', 'Barbell Shrug', 'Dumbbell Shrug'], ['uback'], ['forearms'], 'TrapeziusUpper/BBShrug'],
  [['Deadlift', 'Conventional Deadlift'], ['glutes', 'hams'], ['quads', 'uback', 'forearms'], 'GluteusMaximus/BBDeadlift'],
  [['Sumo Deadlift'], ['glutes', 'quads'], ['hams', 'uback', 'forearms'], 'ErectorSpinae/BBSumoDeadlift'],
  // Arms
  [['Barbell Curl', 'EZ-Bar Curl', 'EZ Bar Curl'], ['biceps'], ['forearms'], 'Biceps/BBCurl'],
  [['Dumbbell Curl', 'Bicep Curl', 'Biceps Curl', 'Incline Dumbbell Curl'], ['biceps'], ['forearms'], 'Biceps/DBCurl'],
  [['Hammer Curl'], ['biceps'], ['forearms'], 'Brachioradialis/DBHammerCurl'],
  [['Preacher Curl'], ['biceps'], [], 'Brachialis/BBPreacherCurl'],
  [['Cable Curl'], ['biceps'], [], 'Biceps/CBCurl'],
  [['Tricep Pushdown', 'Triceps Pushdown', 'Cable Pushdown', 'Rope Pushdown'], ['triceps'], [], 'Triceps/CBPushdown'],
  [['Skull Crusher', 'Lying Triceps Extension'], ['triceps'], [], 'Triceps/BBLyingTriExtSC'],
  [['Overhead Tricep Extension', 'Overhead Triceps Extension'], ['triceps'], [], 'Triceps/CBTriExt'],
  [['Close-Grip Bench Press', 'Close Grip Bench'], ['triceps', 'chest'], ['fdelt'], 'Triceps/BBCloseGripBenchPress'],
  [['Wrist Curl'], ['forearms'], [], 'WristFlexors/BBWristCurl'],
  [['Reverse Curl'], ['forearms'], ['biceps'], 'Brachioradialis/BBReverseCurl'],
  // Legs
  [['Squat', 'Back Squat', 'Barbell Squat'], ['quads', 'glutes'], [], 'Quadriceps/BBSquat'],
  [['Front Squat'], ['quads'], ['glutes', 'abs'], 'Quadriceps/BBFrontSquat'],
  [['Hack Squat'], ['quads'], ['glutes'], 'Quadriceps/SLHackSquat'],
  [['Leg Press'], ['quads'], ['glutes'], 'Quadriceps/SL45LegPress'],
  [['Bulgarian Split Squat', 'Split Squat'], ['quads', 'glutes'], [], 'Quadriceps/DBSingleLegSplitSquat'],
  [['Lunge', 'Walking Lunge', 'Lunges'], ['quads', 'glutes'], [], 'Quadriceps/DBLunge'],
  [['Leg Extension'], ['quads'], [], 'Quadriceps/LVLegExtension'],
  [['Romanian Deadlift', 'RDL', 'Stiff-Leg Deadlift'], ['hams', 'glutes'], ['uback', 'forearms'], 'OlympicLifts/RomanianDeadlift'],
  [['Good Morning'], ['hams'], ['glutes'], 'Hamstrings/BBGoodMorning'],
  [['Leg Curl', 'Lying Leg Curl', 'Seated Leg Curl', 'Hamstring Curl'], ['hams'], [], 'Hamstrings/LVLyingLegCurl'],
  [['Hip Thrust', 'Barbell Hip Thrust'], ['glutes'], ['hams'], 'GluteusMaximus/BBHipThrust'],
  [['Glute Bridge'], ['glutes'], ['hams']],
  [['Calf Raise', 'Standing Calf Raise', 'Seated Calf Raise'], ['calves'], [], 'Gastrocnemius/BBStandingCalfRaise'],
  // Abs
  [['Hanging Leg Raise', 'Leg Raise'], ['abs'], [], 'HipFlexors/BWHangingLegRaiseAbStrap'],
  [['Cable Crunch'], ['abs'], [], 'RectusAbdominis/CBKneelingCrunch'],
  [['Crunch', 'Sit-Up', 'Situp'], ['abs'], [], 'RectusAbdominis/BWCrunch'],
  [['Ab Wheel Rollout', 'Ab Wheel'], ['abs'], []],
  [['Plank'], ['abs'], [], 'RectusAbdominis/BWFrontPlank'],
];

// The original six muscle groups, used to convert old settings and backups.
export const OLD_GROUPS = {
  chest: ['chest'], back: ['lats', 'uback'], arms: ['biceps', 'triceps'],
  legs: ['quads', 'hams', 'glutes'], shoulders: ['fdelt', 'sdelt', 'rdelt'], abs: ['abs'],
};
