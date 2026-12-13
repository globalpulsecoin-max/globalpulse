// RSS feeds used by auto-publish. `category` must match a category slug in the database.
// Add, remove or comment out lines freely.
export const FEEDS = [
  // BBC News
  { url: 'https://feeds.bbci.co.uk/news/world/rss.xml', category: 'world', source: 'BBC News' },
  { url: 'https://feeds.bbci.co.uk/news/technology/rss.xml', category: 'technology', source: 'BBC News' },
  { url: 'https://feeds.bbci.co.uk/news/business/rss.xml', category: 'business', source: 'BBC News' },
  { url: 'https://feeds.bbci.co.uk/news/science_and_environment/rss.xml', category: 'science', source: 'BBC News' },
  { url: 'https://feeds.bbci.co.uk/news/health/rss.xml', category: 'health', source: 'BBC News' },
  { url: 'https://feeds.bbci.co.uk/news/entertainment_and_arts/rss.xml', category: 'entertainment', source: 'BBC News' },
  { url: 'https://feeds.bbci.co.uk/sport/rss.xml', category: 'sports', source: 'BBC Sport' },

  // Indian sources
  { url: 'https://timesofindia.indiatimes.com/rssfeedstopstories.cms', category: 'india', source: 'Times of India' },
  { url: 'https://timesofindia.indiatimes.com/rssfeeds/1221656.cms', category: 'business', source: 'Times of India' },
  { url: 'https://timesofindia.indiatimes.com/rssfeeds/66949542.cms', category: 'technology', source: 'Times of India' },
  { url: 'https://timesofindia.indiatimes.com/rssfeeds/4719148.cms', category: 'sports', source: 'Times of India' },
  { url: 'https://timesofindia.indiatimes.com/rssfeeds/1081479906.cms', category: 'entertainment', source: 'Times of India' },
  { url: 'https://www.thehindu.com/news/national/feeder/default.rss', category: 'india', source: 'The Hindu' },
  { url: 'https://www.thehindu.com/business/feeder/default.rss', category: 'business', source: 'The Hindu' },
  { url: 'https://www.thehindu.com/sci-tech/technology/feeder/default.rss', category: 'technology', source: 'The Hindu' },
  { url: 'https://www.thehindu.com/sci-tech/science/feeder/default.rss', category: 'science', source: 'The Hindu' },
  { url: 'https://www.thehindu.com/sport/feeder/default.rss', category: 'sports', source: 'The Hindu' },
  { url: 'https://www.thehindu.com/entertainment/feeder/default.rss', category: 'entertainment', source: 'The Hindu' },
  { url: 'https://indianexpress.com/feed/', category: 'india', source: 'Indian Express' },
  { url: 'https://indianexpress.com/section/technology/feed/', category: 'technology', source: 'Indian Express' },
  { url: 'https://indianexpress.com/section/sports/feed/', category: 'sports', source: 'Indian Express' },
  { url: 'https://indianexpress.com/section/entertainment/feed/', category: 'entertainment', source: 'Indian Express' },

  // World
  { url: 'https://www.aljazeera.com/xml/rss/all.xml', category: 'world', source: 'Al Jazeera' },
  { url: 'https://www.theguardian.com/world/rss', category: 'world', source: 'The Guardian' },

  // Science / environment
  { url: 'https://www.nasa.gov/rss/dyn/breaking_news.rss', category: 'science', source: 'NASA' },
  { url: 'https://www.sciencedaily.com/rss/top/science.xml', category: 'science', source: 'Science Daily' },
  { url: 'https://www.sciencedaily.com/rss/top/environment.xml', category: 'environment', source: 'Science Daily' },
  { url: 'https://www.theguardian.com/environment/rss', category: 'environment', source: 'The Guardian' },

  // Tech
  { url: 'https://techcrunch.com/feed/', category: 'technology', source: 'TechCrunch' },
  { url: 'https://www.wired.com/feed/rss', category: 'technology', source: 'Wired' },
  { url: 'https://feeds.arstechnica.com/arstechnica/index', category: 'technology', source: 'Ars Technica' },

  // Business
  { url: 'https://www.livemint.com/rss/news', category: 'business', source: 'Mint' },
  { url: 'https://economictimes.indiatimes.com/rssfeedstopstories.cms', category: 'business', source: 'Economic Times' },

  // Health
  { url: 'https://www.who.int/rss-feeds/news-english.xml', category: 'health', source: 'WHO' },
  { url: 'https://www.sciencedaily.com/rss/top/health.xml', category: 'health', source: 'Science Daily' },

  // Sports
  { url: 'https://www.espn.com/espn/rss/news', category: 'sports', source: 'ESPN' },
  { url: 'https://www.espncricinfo.com/rss/content/story/feeds/0.xml', category: 'sports', source: 'ESPNcricinfo' },
];
