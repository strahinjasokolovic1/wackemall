// Paleta iz HZS 2026 (src/styles/_variables.scss) + par nijansi za sluz.
// Cista bela i cista crna se ne koriste, kao i na sajtu.
export const C = {
  lightGreen: '#C4F2B5',
  green: '#76E671',
  darkGreen: '#1DBB61',
  slime: '#4FA36A', // tamna "sluzava" senka (izmedju zelene i ljubicaste)
  lightPurple: '#89198E',
  purple: '#633174',
  darkPurple: '#3B0D4A',
  gray: '#6A717C',
  darkGray: '#4B4E53',
  white: '#E3E9F2',
  black: '#1C160D',
} as const;

export type Color = (typeof C)[keyof typeof C];
