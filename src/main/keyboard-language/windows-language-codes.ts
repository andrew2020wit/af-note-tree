/**
 * ISO 639 codes by the primary language id of Windows, 16 in a row, starting from 0. A dash is an
 * id without a language. Source: `CultureInfo.GetCultures` of .NET.
 */
const codesByPrimaryId = `
  -   ar  bg  ca  zh  cs  da  de  el  en  es  fi  fr  he  hu  is
  it  ja  ko  nl  nb  pl  pt  rm  ro  ru  sr  sk  sq  sv  th  tr
  ur  id  uk  be  sl  et  lv  lt  tg  fa  vi  hy  az  eu  hsb mk
  st  ts  tn  ve  xh  zu  af  ka  fo  hi  mt  se  ga  yi  ms  kk
  ky  sw  tk  uz  tt  bn  pa  gu  or  ta  te  kn  ml  as  mr  sa
  mn  bo  cy  km  lo  my  gl  kok mni sd  syr si  chr iu  am  tzm
  ks  ne  fy  ps  fil dv  bin ff  ha  ibb yo  quz nso ba  lb  kl
  ig  kr  om  ti  gn  haw la  so  ii  pap arn -   moh -   br  -
  ug  mi  oc  co  gsw sah quc rw  wo  -   -   -   fa  -   -   -
  -   gd  ku
`
  .trim()
  .split(/\s+/);

/** Languages that share the primary id with another one. */
const codesByFullId: Partial<Record<number, string>> = {
  0x041a: 'hr',
  0x101a: 'hr',
  0x141a: 'bs',
  0x201a: 'bs',
  0x0814: 'nn',
  0x082e: 'dsb',
  0x0c51: 'dz',
};

/** Accepts a language id or a handle of a layout, which has the id in its lower half. */
export function findLanguageCode(layout: number): string | null {
  const languageId = layout & 0xffff;
  const code = codesByFullId[languageId] ?? codesByPrimaryId[languageId & 0x3ff];

  return code === undefined || code === '-' ? null : code;
}
