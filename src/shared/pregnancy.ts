import { dn } from './cycle';
import type { Settings } from './types';

/*
 * Pregnancy dating and the week-by-week guide.
 * A pregnancy is dated from the first day of the last period, as midwives
 * do: the due date is 280 days (40 weeks) later, and "week 12" means 12 full
 * weeks have passed since that day.
 */

export const PREG_DAYS = 280;

export type PregSettings = Pick<Settings, 'pregStart' | 'pregEnd'>;

/** True while a pregnancy is being tracked and hasn't been ended. */
export function isPregnant(S: Partial<PregSettings>): boolean {
  return !!S.pregStart && !S.pregEnd;
}

export interface PregDay {
  /** Days since the first day of the last period. */
  days: number;
  week: number;
  /** Day within the week, 0 to 6. */
  day: number;
  trimester: 1 | 2 | 3;
  due: number;
  daysToDue: number;
}

/** Where a day falls in a pregnancy dated from `start` (a "YYYY-MM-DD" key). */
export function pregDay(start: string, d: number): PregDay {
  const s = dn(start);
  const days = Math.max(0, d - s);
  const week = Math.floor(days / 7);
  const due = s + PREG_DAYS;
  return { days, week, day: days % 7, trimester: week < 14 ? 1 : week < 28 ? 2 : 3, due, daysToDue: due - d };
}

/**
 * Whether a day is logged as a pregnancy day (symptoms and notes) rather than
 * a cycle day. The first two weeks after the last period are logged as normal,
 * so that period's flow can still be edited.
 */
export function isPregLogDay(S: Partial<PregSettings>, d: number): boolean {
  if (!S.pregStart) return false;
  return d >= dn(S.pregStart) + 14 && (!S.pregEnd || d <= dn(S.pregEnd));
}

/** Whether a day falls within the tracked pregnancy (from the last period to the end, or today). */
export function inPregnancy(S: Partial<PregSettings>, d: number): boolean {
  if (!S.pregStart) return false;
  return d >= dn(S.pregStart) && (!S.pregEnd || d <= dn(S.pregEnd));
}

export function dueDate(start: string): number {
  return dn(start) + PREG_DAYS;
}

/** "24 weeks 3 days", "1 week", "5 days". */
export function weeksDays(days: number): string {
  const w = Math.floor(Math.abs(days) / 7), d = Math.abs(days) % 7;
  const ws = w ? w + (w === 1 ? ' week' : ' weeks') : '';
  const ds = d ? d + (d === 1 ? ' day' : ' days') : '';
  return [ws, ds].filter(Boolean).join(' ') || '0 days';
}

export const TRIMESTER = ['', 'First trimester', 'Second trimester', 'Third trimester'] as const;

export const PREG_SYMPTOMS = [
  'Nausea', 'Vomiting', 'Tiredness', 'Tender breasts', 'Heartburn', 'Constipation', 'Bloating',
  'Headache', 'Back pain', 'Pelvic pain', 'Cramping', 'Spotting or bleeding', 'Dizziness',
  'Needing to wee more', 'Food cravings', 'Food aversions', 'Mood swings', 'Trouble sleeping',
  'Leg cramps', 'Swelling', 'Breathlessness', 'Itching', 'Braxton Hicks',
];

export const SEVERITY = ['', 'Mild', 'Moderate', 'Severe'] as const;

export interface WeekGuide {
  week: number;
  /** "a lime". Used as "About the size of a lime". */
  size: string;
  /** Typical length in cm. Crown to rump up to week 19, head to heel from week 20. */
  cm: number;
  /** Typical weight in grams. 0 means under 1 g. */
  g: number;
  baby: string[];
  you: string[];
}

/** Length is measured crown to rump until this week, then head to heel. */
export const HEAD_TO_HEEL_FROM = 20;

/*
 * Typical sizes and milestones, gathered from common UK pregnancy guides
 * (NHS "Start for Life" week-by-week pages and similar). Every pregnancy
 * differs, so these are shown as estimates.
 */
export const WEEKS: WeekGuide[] = [
  { week: 4, size: 'a poppy seed', cm: 0.1, g: 0,
    baby: ['The fertilised egg has settled into the lining of your womb.', 'The cells are dividing into layers that will become every part of your baby.'],
    you: ['Your period is due around now, and a pregnancy test may show positive.', 'Many people feel nothing yet. Some notice light spotting or mild cramps.'] },
  { week: 5, size: 'a sesame seed', cm: 0.2, g: 0,
    baby: ['The neural tube, which becomes the brain and spine, is starting to form.', 'A tiny heart is beginning to develop.'],
    you: ['Tiredness, tender breasts and needing to wee more often are common early signs.', 'Folic acid (400 micrograms a day) is recommended until week 12.'] },
  { week: 6, size: 'a lentil', cm: 0.6, g: 0,
    baby: ['The heart has started to beat, and may be seen on an early scan.', 'Small buds that will become arms and legs are appearing.'],
    you: ['Morning sickness often starts around now, and it can happen at any time of day.', 'Contact your GP or a midwife to book your first appointment.'] },
  { week: 7, size: 'a blueberry', cm: 1.3, g: 0,
    baby: ['The brain is growing quickly.', 'Eyes, ears and a mouth are starting to take shape.'],
    you: ['Strong smells or certain foods may suddenly put you off.', 'Hormone changes can bring mood swings.'] },
  { week: 8, size: 'a raspberry', cm: 1.6, g: 1,
    baby: ['Fingers and toes are starting to form, still joined by webbing.', 'The baby is making small movements you can’t feel yet.'],
    you: ['Your womb is growing, which can cause mild aches low in your tummy.', 'Your booking appointment with a midwife usually happens between weeks 8 and 10.'] },
  { week: 9, size: 'a cherry', cm: 2.3, g: 2,
    baby: ['The face is forming, with eyelids and a tiny nose.', 'The main organs are in place and starting to develop.'],
    you: ['Your waistline may begin to thicken a little.', 'Heartburn and constipation are common as digestion slows.'] },
  { week: 10, size: 'a strawberry', cm: 3.1, g: 4,
    baby: ['Bones are starting to harden.', 'Tiny nails are beginning to grow on fingers and toes.'],
    you: ['You may notice veins looking more visible as your blood volume rises.', 'Sickness and tiredness are often at their peak around now.'] },
  { week: 11, size: 'a fig', cm: 4.1, g: 7,
    baby: ['The baby can open and close its hands.', 'Hair follicles are forming.'],
    you: ['Your dating scan is usually offered between weeks 10 and 14.', 'Some people start to feel a little more energy soon.'] },
  { week: 12, size: 'a lime', cm: 5.4, g: 14,
    baby: ['All the organs, muscles, limbs and bones are in place.', 'From now on the baby is mainly growing and maturing.'],
    you: ['The risk of miscarriage drops noticeably after this point.', 'Your womb is rising above your pelvic bone.'] },
  { week: 13, size: 'a pea pod', cm: 7.4, g: 23,
    baby: ['Vocal cords are forming.', 'The baby may be able to put its thumb in its mouth.'],
    you: ['This is the last week of the first trimester.', 'Nausea often starts to ease over the next few weeks.'] },
  { week: 14, size: 'a lemon', cm: 8.7, g: 43,
    baby: ['A fine, soft hair called lanugo is starting to cover the body.', 'The baby can squint, frown and grimace.'],
    you: ['Welcome to the second trimester, which many find the easiest stretch.', 'Your appetite may come back.'] },
  { week: 15, size: 'an apple', cm: 10.1, g: 70,
    baby: ['The skeleton is hardening from cartilage into bone.', 'The baby may be able to sense light through closed eyelids.'],
    you: ['A blocked or runny nose is common, caused by pregnancy hormones.', 'Gums may bleed more easily, so keep up dental check-ups (free on the NHS while pregnant).'] },
  { week: 16, size: 'an avocado', cm: 11.6, g: 100,
    baby: ['The baby’s heart is pumping a lot of blood every day.', 'Facial muscles are developing, allowing more expressions.'],
    you: ['You may start to feel flutters of movement between now and week 20, sooner if you’ve been pregnant before.', 'You’ll usually have a midwife appointment around now.'] },
  { week: 17, size: 'a pear', cm: 13, g: 140,
    baby: ['A layer of fat is starting to build up under the skin.', 'The baby is practising sucking and swallowing.'],
    you: ['Your bump may be starting to show.', 'Round ligament pain, a sharp twinge at the side of your bump, is common.'] },
  { week: 18, size: 'a bell pepper', cm: 14.2, g: 190,
    baby: ['The ears are in their final position, and the baby may hear sounds.', 'Fingerprints are forming.'],
    you: ['The anomaly scan is usually offered between weeks 18 and 21.', 'You might feel dizzy if you stand up quickly, so take it slowly.'] },
  { week: 19, size: 'a mango', cm: 15.3, g: 240,
    baby: ['A protective, waxy coating called vernix is forming on the skin.', 'Arms and legs are now in proportion to the body.'],
    you: ['Backache can start as your posture shifts.', 'Sleeping on your side, with a pillow under your bump, may feel more comfortable.'] },
  { week: 20, size: 'a banana', cm: 25.6, g: 300,
    baby: ['You’re halfway there. From this week length is measured from head to heel.', 'The baby is swallowing more and producing meconium, its first poo.'],
    you: ['The top of your womb is around the level of your belly button.', 'Movements are getting easier to feel.'] },
  { week: 21, size: 'a carrot', cm: 26.7, g: 360,
    baby: ['Movements are becoming stronger and more coordinated.', 'The digestive system is maturing.'],
    you: ['Stretch marks may appear on your tummy, breasts or thighs.', 'Leg cramps, especially at night, are common.'] },
  { week: 22, size: 'a spaghetti squash', cm: 27.8, g: 430,
    baby: ['Eyebrows and eyelids are fully formed.', 'The baby can grip with its hands.'],
    you: ['You may notice a dark line, the linea nigra, running down your bump.', 'Braxton Hicks practice tightenings may begin.'] },
  { week: 23, size: 'a large mango', cm: 28.9, g: 500,
    baby: ['The baby can hear your voice and heartbeat.', 'Skin is still thin and slightly see-through.'],
    you: ['Swollen ankles and feet are common, especially in warm weather.', 'Get to know your baby’s pattern of movements from around now.'] },
  { week: 24, size: 'an ear of corn', cm: 30, g: 600,
    baby: ['The lungs are developing the branches and cells needed for breathing.', 'The baby has regular times of sleeping and waking.'],
    you: ['If you haven’t had it yet, the whooping cough vaccine is best given between weeks 20 and 32.', 'Itchy skin over your bump is common as it stretches.'] },
  { week: 25, size: 'a swede', cm: 34.6, g: 660,
    baby: ['The baby is filling out and gaining fat.', 'Responses to touch and sound are growing.'],
    you: ['You may have a midwife appointment at 25 weeks if this is your first baby.', 'Heartburn may return as your bump pushes up on your stomach.'] },
  { week: 26, size: 'a lettuce', cm: 35.6, g: 760,
    baby: ['The eyes are starting to open.', 'Brain activity in response to sound and touch is increasing.'],
    you: ['Trouble sleeping is common as it gets harder to get comfortable.', 'You might feel more breathless as your womb grows.'] },
  { week: 27, size: 'a cauliflower', cm: 36.6, g: 875,
    baby: ['The baby may get hiccups, which feel like rhythmic jolts.', 'The lungs and nervous system keep maturing.'],
    you: ['This is the last week of the second trimester.', 'Restless legs can be a nuisance in the evenings.'] },
  { week: 28, size: 'an aubergine', cm: 37.6, g: 1000,
    baby: ['The baby can blink and has eyelashes.', 'The brain is developing billions of nerve cells.'],
    you: ['Welcome to the third trimester.', 'You may be offered blood tests and the anti-D injection if your blood group is rhesus negative.'] },
  { week: 29, size: 'a butternut squash', cm: 38.6, g: 1200,
    baby: ['Muscles and lungs are maturing.', 'Kicks and stretches are stronger.'],
    you: ['If movements slow down or change, contact your maternity unit straight away. Don’t wait until the next day.', 'Constipation and piles can come back.'] },
  { week: 30, size: 'a cabbage', cm: 39.9, g: 1300,
    baby: ['The baby can tell light from dark.', 'Bone marrow is now making red blood cells.'],
    you: ['Tiredness often returns in the third trimester.', 'Your balance may feel different as your bump grows.'] },
  { week: 31, size: 'a coconut', cm: 41.1, g: 1500,
    baby: ['The baby can turn its head from side to side.', 'Senses are well developed.'],
    you: ['You may leak a little colostrum, the first milk, from your breasts.', 'Needing to wee often comes back as the baby presses on your bladder.'] },
  { week: 32, size: 'a Chinese cabbage', cm: 42.4, g: 1700,
    baby: ['Toenails and fingernails have grown.', 'The baby practises breathing movements.'],
    you: ['Many people start maternity leave between now and week 36.', 'A growth check may be offered.'] },
  { week: 33, size: 'a pineapple', cm: 43.7, g: 1900,
    baby: ['Bones are hardening, though the skull stays soft for birth.', 'The immune system is developing.'],
    you: ['Shortness of breath and heartburn may peak around now.', 'It’s a good time to think about your birth preferences.'] },
  { week: 34, size: 'a cantaloupe melon', cm: 45, g: 2100,
    baby: ['The central nervous system is maturing.', 'The lungs are nearly ready.'],
    you: ['You may have an appointment to talk about your birth plan.', 'Blurred vision can happen. Mention it to your midwife, along with any headaches or swelling.'] },
  { week: 35, size: 'a honeydew melon', cm: 46.2, g: 2400,
    baby: ['There’s less room, so movements may feel more like squirms and rolls.', 'Kidneys are fully developed.'],
    you: ['Pack your hospital bag if you haven’t already.', 'Pelvic pain can increase as your body gets ready for birth.'] },
  { week: 36, size: 'a romaine lettuce', cm: 47.4, g: 2600,
    baby: ['The baby may be settling head down.', 'Lanugo is starting to fall away.'],
    you: ['Your midwife will check which way the baby is lying.', 'You may find it easier to breathe if the baby drops lower.'] },
  { week: 37, size: 'a bunch of Swiss chard', cm: 48.6, g: 2900,
    baby: ['The baby is considered early term from this week.', 'Fat continues to build up for keeping warm after birth.'],
    you: ['Braxton Hicks may get stronger and more frequent.', 'Learn the signs of labour, and when to call your maternity unit.'] },
  { week: 38, size: 'a leek', cm: 49.8, g: 3100,
    baby: ['The baby is practising grasping and has a firm grip.', 'Organs are ready for life outside the womb.'],
    you: ['You may lose your mucus plug, a sign labour may be getting closer.', 'Rest when you can.'] },
  { week: 39, size: 'a small watermelon', cm: 50.7, g: 3300,
    baby: ['The baby is full term.', 'The brain is still growing quickly.'],
    you: ['Your cervix may be starting to soften and open.', 'Keep monitoring movements right up to and during labour.'] },
  { week: 40, size: 'a pumpkin', cm: 51.2, g: 3500,
    baby: ['Your baby is ready to be born.', 'Only a small share of babies arrive on their due date.'],
    you: ['If labour hasn’t started, your midwife may offer a membrane sweep.', 'Call your maternity unit if anything worries you.'] },
  { week: 41, size: 'a large pumpkin', cm: 51.5, g: 3600,
    baby: ['The baby keeps gaining a little weight.', 'Nails may have grown past the fingertips.'],
    you: ['You’ll usually be offered an induction from around now.', 'Keep paying attention to the baby’s movements.'] },
  { week: 42, size: 'a watermelon', cm: 51.7, g: 3700,
    baby: ['The baby is fully developed and ready to be born.', 'Skin may be a little dry and peeling at birth.'],
    you: ['Most babies arrive by now. Your midwife will talk to you about extra monitoring and induction.', 'Contact your maternity unit if anything feels different.'] },
];

export function weekGuide(week: number): WeekGuide | null {
  if (week < 4) return null;
  return WEEKS[Math.min(week, 42) - 4];
}

export function fmtWeight(g: number): string {
  if (g < 1) return 'Under 1 g';
  if (g >= 1000) return (g / 1000).toFixed(1).replace(/\.0$/, '') + ' kg';
  return g + ' g';
}
export function fmtLength(cm: number): string {
  return cm < 1 ? Math.round(cm * 10) + ' mm' : String(cm).replace(/\.0$/, '') + ' cm';
}

export const PREG_DISCLAIMER = 'Sizes and development are typical estimates and every pregnancy is different. Bloom isn’t medical advice, so always follow your midwife or GP.';
