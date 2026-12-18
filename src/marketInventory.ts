import type { Book, Category } from './catalog'

export const campuses = {
  iisc: ['Bengaluru', 'IISc Bengaluru', 'Malleshwaram', 3.2],
  christ: ['Bengaluru', 'Christ University', 'Koramangala', 5.4],
  du: ['Delhi', 'University of Delhi', 'North Campus', 7.1],
  iitd: ['Delhi', 'IIT Delhi', 'Hauz Khas', 9.8],
  iitb: ['Mumbai', 'IIT Bombay', 'Powai', 11.2],
  xaviers: ['Mumbai', "St. Xavier’s College", 'Fort', 4.8],
  sppu: ['Pune', 'Savitribai Phule Pune University', 'Ganeshkhind', 5.9],
  coep: ['Pune', 'COEP Technological University', 'Shivajinagar', 2.4],
  iitm: ['Chennai', 'IIT Madras', 'Adyar', 8.1],
  uoh: ['Hyderabad', 'University of Hyderabad', 'Gachibowli', 13.4],
} as const

const palettes = {
  ochre: ['#efe2c3', '#ad701e', '#211a13'],
  indigo: ['#e7e5ed', '#202a49', '#f4dfb3'],
  cream: ['#e6e9e1', '#eee6d4', '#252b23'],
  emerald: ['#e1e9df', '#1a4739', '#f4dfb3'],
  clay: ['#efdfd3', '#833e30', '#fff0d7'],
  cobalt: ['#dde6ef', '#29446a', '#f5f0e3'],
  wine: ['#eee3e8', '#64273e', '#faead5'],
} as const

type Seed = [id: string, title: string, author: string, isbn: string, category: Exclude<Category, 'All books'>, genre: string, subject: string, campus: keyof typeof campuses, price: number, deposit: number, palette: keyof typeof palettes, edition: string, keywords: string, overrides?: Partial<Book>]
const psychologyOfMoneyMetadata = { subtitle: 'Timeless lessons on wealth, greed, and happiness', isbn10: '0857197681', publisher: 'Harriman House', year: '2020', pages: '256', audience: 'General readers interested in personal finance' }

const rows: Seed[] = [
  ['money', 'The Psychology of Money', 'Morgan Housel', '9780857197689', 'Business', 'Personal finance', '', 'iisc', 7, 100, 'ochre', '1st edition', 'investing finance wealth behavioural economics', { image: 'shelf-0.webp', metadata: psychologyOfMoneyMetadata, note: 'Short, thoughtful stories about the ways we think about money, risk, and wealth.', binding: 'Paperback', rating: 4.9, popularity: 98, distance: 2.4 }],
  ['midnight', 'The Midnight Library', 'Matt Haig', '9781786892737', 'Fiction', 'Speculative fiction', '', 'du', 9, 110, 'indigo', '1st edition', 'fantasy parallel lives contemporary novels', { image: 'shelf-1.webp', note: 'Between life and death is a library of every life you could have lived.', binding: 'Hardcover', rating: 4.8, popularity: 95 }],
  ['algorithms', 'Introduction to Algorithms', 'Thomas H. Cormen et al.', '9780262046305', 'Programming', 'Computer science', 'Computer Science', 'iisc', 15, 300, 'cobalt', '4th edition', 'CLRS data structures sorting graphs coding', { binding: 'Hardcover', rating: 5, popularity: 93, condition: 'Like new' }],
  ['habits', 'Atomic Habits', 'James Clear', '9780735211292', 'Self-development', 'Productivity', '', 'iitb', 10, 150, 'cream', '1st edition', 'habits motivation psychology small changes', { image: 'shelf-2.webp', note: 'A practical guide to making small changes that add up over time.', rating: 4.9, popularity: 92 }],
  ['small', 'The God of Small Things', 'Arundhati Roy', '9780812979657', 'Literature', 'Indian literature', '', 'sppu', 6, 80, 'emerald', 'Reprint', 'Kerala family Indian Booker literary fiction', { image: 'shelf-3.webp', note: 'A family story set in Kerala, told through the memories of two twins.', rating: 4.7, popularity: 91 }],
  ['laxmikanth', 'Indian Polity', 'M. Laxmikanth', '9789355325341', 'Competitive Exams', 'Exam preparation', 'Political Science', 'du', 8, 150, 'wine', '7th edition', 'UPSC civil services constitution government IAS', { rating: 4.8, popularity: 90 }],
  ['ways', 'Ways of Seeing', 'John Berger', '9780140135152', 'Academics', 'Art criticism', 'Visual Arts', 'du', 5, 60, 'clay', 'Reprint', 'art visual culture photography design', { note: 'An invitation to look again at images, art, and the assumptions behind them.' }],
  ['malgudi', 'Malgudi Days', 'R. K. Narayan', '9780143039655', 'Fiction', 'Indian literature', '', 'christ', 0, 0, 'clay', 'Reprint', 'short stories Indian village South India', { note: 'Vivid, quietly funny short stories about life in an imagined South Indian town.', binding: 'Paperback' }],
  ['python', 'Python Crash Course', 'Eric Matthes', '9781718502703', 'Programming', 'Computer science', 'Computer Science', 'coep', 12, 200, 'emerald', '3rd edition', 'beginner coding programming games Django', { condition: 'Like new' }],
  ['clean', 'Clean Code', 'Robert C. Martin', '9780132350884', 'Programming', 'Software engineering', 'Computer Science', 'iitb', 11, 160, 'cobalt', '1st edition', 'refactoring coding agile software craftsmanship'],
  ['designing-data', 'Designing Data-Intensive Applications', 'Martin Kleppmann', '9781449373320', 'Programming', 'Software engineering', 'Computer Science', 'iitm', 14, 260, 'cream', '1st edition', 'distributed systems databases streaming engineering', { availability: 'On loan' }],
  ['campbell', 'Campbell Biology', 'Lisa A. Urry et al.', '9780135188743', 'Academics', 'Science', 'Biology', 'iisc', 18, 450, 'emerald', '12th edition', 'genetics ecology cell biology textbook', { binding: 'Hardcover', condition: 'Good' }],
  ['griffiths', 'Introduction to Electrodynamics', 'David J. Griffiths', '9781108420419', 'Academics', 'Science', 'Physics', 'iitm', 13, 240, 'wine', '4th edition', 'electromagnetism equations engineering physics'],
  ['network', 'Computer Networking', 'James Kurose and Keith Ross', '9780136681557', 'Academics', 'Computer science', 'Computer Science', 'coep', 12, 250, 'cobalt', '8th edition', 'TCP IP networks protocols top down'],
  ['economics', 'Principles of Economics', 'N. Gregory Mankiw', '9780357038314', 'Academics', 'Economics', 'Economics', 'xaviers', 13, 200, 'ochre', '9th edition', 'microeconomics macroeconomics markets', { availability: 'On loan' }],
  ['ncert', 'Themes in Indian History', 'NCERT', '', 'Competitive Exams', 'Exam preparation', 'History', 'du', 0, 0, 'cream', 'Revised edition', 'UPSC history ancient civilisation class 12', { condition: 'Well read', language: 'Hindi' }],
  ['quant', 'Quantitative Aptitude', 'R. S. Aggarwal', '9789352837329', 'Competitive Exams', 'Exam preparation', 'Mathematics', 'uoh', 6, 100, 'cobalt', 'Revised edition', 'CAT bank SSC mathematics arithmetic exams'],
  ['india', 'India After Gandhi', 'Ramachandra Guha', '9789382616979', 'Non-fiction', 'History', 'History', 'iitd', 10, 160, 'clay', 'Revised edition', 'modern India independence history politics'],
  ['sapiens', 'Sapiens', 'Yuval Noah Harari', '9780099590088', 'Non-fiction', 'History', 'History', 'iitb', 8, 100, 'cream', 'Reprint', 'human history anthropology civilisation evolution'],
  ['lean', 'The Lean Startup', 'Eric Ries', '9780307887894', 'Business', 'Entrepreneurship', '', 'christ', 9, 120, 'cobalt', '1st edition', 'startup entrepreneurship product innovation business'],
  ['deep', 'Deep Work', 'Cal Newport', '9781455586691', 'Self-development', 'Productivity', '', 'sppu', 7, 90, 'indigo', '1st edition', 'focus productivity attention work habits'],
  ['palace', 'The Palace of Illusions', 'Chitra Banerjee Divakaruni', '9781400096206', 'Fiction', 'Mythological fiction', '', 'uoh', 7, 90, 'wine', 'Reprint', 'Mahabharata Draupadi mythology historical retelling'],
  ['kafka', 'Kafka on the Shore', 'Haruki Murakami', '9781400079278', 'Fiction', 'Magical realism', '', 'iitm', 9, 100, 'indigo', 'Reprint', 'Japanese fiction magical realism cats translation'],
  ['godaan', 'Godaan', 'Munshi Premchand', '', 'Literature', 'Indian literature', '', 'iitd', 0, 0, 'clay', 'Reprint', 'Hindi classic rural India farmers literature', { language: 'Hindi', condition: 'Well read' }],
  ['ponniyin', 'Ponniyin Selvan, Vol. 1', 'Kalki Krishnamurthy', '', 'Literature', 'Historical fiction', '', 'iitm', 5, 60, 'emerald', 'Reprint', 'Tamil Chola historical novel epic', { language: 'Tamil' }],
  ['money-copy', 'The Psychology of Money', 'Morgan Housel', '9780857197689', 'Business', 'Personal finance', '', 'coep', 5, 70, 'ochre', '1st edition', 'investing finance wealth behavioural economics', { workId: 'money', image: 'shelf-0.webp', metadata: psychologyOfMoneyMetadata, binding: 'Paperback', condition: 'Well read' }],
  ['midnight-copy', 'The Midnight Library', 'Matt Haig', '9781786892737', 'Fiction', 'Speculative fiction', '', 'christ', 7, 90, 'indigo', '1st edition', 'fantasy parallel lives contemporary novels', { workId: 'midnight', image: 'shelf-1.webp', availability: 'On loan', binding: 'Hardcover' }],
  ['habits-copy', 'Atomic Habits', 'James Clear', '9780735211292', 'Self-development', 'Productivity', '', 'uoh', 8, 100, 'cream', '1st edition', 'habits motivation psychology small changes', { workId: 'habits', image: 'shelf-2.webp', condition: 'Well read' }],
]

export const marketInventory: Book[] = rows.map(([id, title, author, isbn, category, genre, subject, location, price, deposit, palette, edition, keywords, overrides], index) => {
  const [city, university, area, distance] = campuses[location]
  const [tint, cover, coverInk] = palettes[palette]
  return {
    id, workId: id, title, author, isbn, category, genre, subject, city, university, area, distance,
    price, deposit, tint, cover, coverInk, edition, keywords, design: index % 5,
    language: 'English', condition: index % 4 === 2 ? 'Like new' : 'Good', binding: index % 5 === 0 ? 'Hardcover' : 'Paperback',
    availability: 'Available', minDays: index % 4 === 2 ? 3 : 1, maxDays: [14, 21, 30, 7][index % 4],
    rating: Number((4.2 + (index % 8) / 10).toFixed(1)), popularity: 80 - index,
    verified: index % 5 !== 4, daysAgo: (index * 7) % 29 + 1,
    note: `A community copy of ${title}, available for pickup near ${university}.`,
    ...overrides,
  }
})
