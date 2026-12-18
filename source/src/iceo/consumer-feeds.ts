import type {SourceDefinition} from './contracts.js';
// Rechecked the registered GOV.UK and NCSC terms and exact 200 feed
// identities on 2026-12-18. OGL v3, publisher text only. Atom updates
// remain updates, never a new publication date or a product risk verdict.
const rights={rightsCheckedAt:'2026-12-18',rightsReviewBy:'2027-01-17'} as const;
export const CONSUMER_FEEDS:readonly SourceDefinition[]=Object.freeze([
 {...rights,id:'govuk-products',label:'UK product safety alerts and recalls',publisher:'UK Government',topic:'public-affairs',adapter:'reviewed-feed',endpoint:'https://www.gov.uk/product-safety-alerts-reports-recalls.atom',homepage:'https://www.gov.uk/product-safety-alerts-reports-recalls',termsUrl:'https://www.gov.uk/help/terms-conditions',
  attribution:'Contains public sector information licensed under the Open Government Licence v3.0 (https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/). Source: GOV.UK / Office for Product Safety and Standards. No third-party photos, logos or endorsement.',
  scope:'UK Office for Product Safety and Standards product alert, report and recall listings, last 30 days of the available feed. Not worldwide recall coverage, food, vehicles or medicines. Feed update dates are not recall dates.',
  feed:{format:'atom',title:'Product Safety Alerts, Reports and Recalls',homeOrigin:'https://www.gov.uk',articleOrigins:['https://www.gov.uk'],articlePaths:['/product-safety-alerts-reports-recalls/'],dateField:'updated',dateLabel:'Updated',summary:'summary',refreshSeconds:1800,windowDays:30,
   boundary:'UK product-safety publisher listing. Updated is the feed update date; the original recall or alert may be older. Check the exact model, batch, affected country and original instructions. No personal exposure or current recall status is inferred.'}},
 {...rights,id:'ncsc-news',label:'NCSC cyber security news',publisher:'UK National Cyber Security Centre',topic:'digital-life',adapter:'reviewed-feed',endpoint:'https://www.ncsc.gov.uk/api/1/services/v1/news-rss-feed.xml',homepage:'https://www.ncsc.gov.uk/information/rss-feeds',termsUrl:'https://www.ncsc.gov.uk/section/about-this-website/terms-and-conditions',
  attribution:'Contains public sector information licensed under the Open Government Licence v3.0 (https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/). Source: National Cyber Security Centre. Original feed text only; no third-party media, logos or endorsement.',
  scope:'UK NCSC news in its available feed, last 30 days. Includes organisational cyber-security news; not every consumer scam, a real-time attack feed or an assessment of your devices.',
  feed:{format:'rss',title:'News Feed',homeOrigin:'https://www.ncsc.gov.uk',articleOrigins:['https://www.ncsc.gov.uk'],articlePaths:['/news/'],dateField:'pubDate',dateLabel:'Published',summary:'description',refreshSeconds:3600,windowDays:30,
   boundary:'NCSC publisher news or excerpt. Guidance and warnings retain their stated audience and jurisdiction. No personal breach, device vulnerability, emergency status or independent corroboration is inferred.'}},
]);
