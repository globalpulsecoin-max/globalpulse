// Instagram hashtags for a story — used by the automatic posts, Admin → Instagram, the daily newspaper and Top 10.
// About 15 tags: GlobalPulse + the story's category + places and topics found in the text + general reach tags.
const CAT = {
  india: ['#india', '#indianews'], world: ['#worldnews', '#international', '#globalnews'],
  business: ['#business', '#economy', '#businessnews'], economy: ['#economy', '#business'],
  technology: ['#technology', '#tech', '#technews'], tech: ['#technology', '#tech', '#technews'],
  sports: ['#sports', '#sportsnews'], sport: ['#sports', '#sportsnews'],
  entertainment: ['#entertainment', '#bollywood', '#entertainmentnews'],
  science: ['#science', '#sciencenews'], health: ['#health', '#healthnews'],
  environment: ['#environment', '#climate', '#nature'], politics: ['#politics', '#indianpolitics'],
};
const TOPIC = [
  [/cricket|ipl|bcci|test match|odi|t20/i, ['#cricket', '#teamindia', '#indiancricket']],
  [/football|fifa|isl\b/i, ['#football']],
  [/isro|chandrayaan|gaganyaan|space|nasa/i, ['#isro', '#space']],
  [/sensex|nifty|stock market|share market|ipo\b/i, ['#stockmarket', '#sensex', '#nifty']],
  [/\brbi\b|repo rate|inflation|rupee/i, ['#rbi', '#economy']],
  [/election|poll|vote|lok sabha|assembly/i, ['#elections']],
  [/\bai\b|artificial intelligence|chatgpt|openai/i, ['#ai', '#artificialintelligence']],
  [/rain|monsoon|cyclone|flood|heatwave|weather|imd\b/i, ['#weather', '#monsoon']],
  [/earthquake|landslide|disaster/i, ['#disaster']],
  [/bollywood|box office|film|movie/i, ['#bollywood', '#movies']],
  [/forest|wildlife|tiger|elephant|pollution/i, ['#wildlife', '#environment']],
  [/budget|gst|income tax|tax\b/i, ['#budget', '#tax']],
  [/train|railway|metro|airport|flight|airline|indigo/i, ['#travel', '#transport']],
];
const PLACES = [
  [/bengaluru|bangalore/i, ['#bengaluru', '#bangalore', '#karnataka']], [/karnataka|mysuru|mysore|hubballi|mangaluru/i, ['#karnataka']],
  [/mumbai|maharashtra|pune/i, ['#mumbai', '#maharashtra']], [/delhi/i, ['#delhi']], [/chennai|tamil nadu/i, ['#chennai', '#tamilnadu']],
  [/hyderabad|telangana/i, ['#hyderabad']], [/kolkata|west bengal/i, ['#kolkata']], [/kerala|kochi/i, ['#kerala']],
  [/gujarat|ahmedabad/i, ['#gujarat']], [/uttar pradesh|lucknow/i, ['#uttarpradesh']], [/bihar|patna/i, ['#bihar']],
  [/goa\b/i, ['#goa']], [/kashmir/i, ['#kashmir']], [/\bus\b|usa|america|trump|washington/i, ['#usa']],
  [/china|beijing/i, ['#china']], [/pakistan/i, ['#pakistan']], [/russia|ukraine/i, ['#russia', '#ukraine']],
  [/israel|gaza|iran/i, ['#middleeast']], [/\buk\b|britain|london/i, ['#uk']],
];
const REACH = ['#news', '#latestnews', '#newsupdate', '#newstoday', '#dailynews', '#indianews', '#headlines', '#currentaffairs',
  '#trending', '#trendingnews', '#viral', '#explore', '#explorepage', '#instanews', '#newsoftheday', '#india', '#world'];

export function hashtagsFor(a = {}, { extra = [], max = 20 } = {}) {   // Instagram allows up to 30
  const text = `${a.title || ''} ${a.excerpt || ''} ${a.location || ''}`;
  const cat = String(a.category?.slug || a.category?.name || '').toLowerCase().replace(/[^a-z]/g, '');
  const tags = ['#globalpulse', '#globalpulsenews'];
  if (a.is_breaking || a.breaking) tags.push('#breakingnews');
  tags.push(...extra);
  tags.push(...(CAT[cat] || (cat ? [`#${cat}`, `#${cat}news`] : [])));
  for (const [re, t] of PLACES) if (re.test(text)) tags.push(...t);
  for (const [re, t] of TOPIC) if (re.test(text)) tags.push(...t);
  tags.push(...REACH);
  return [...new Set(tags.map(t => t.toLowerCase()))].slice(0, max).join(' ');
}
