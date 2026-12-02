export interface Post {
	slug: string;
	title: string;
	body: string;
	pubDate: Date;
}

interface CollectionEntry {
	slug: string;
	body: string;
	data: { title?: string; pubDate?: Date };
}

const WORDS_PER_MINUTE = 230;

/** The content schema requires title and pubDate; this drops anything that slipped past it. */
export function toPosts(entries: readonly CollectionEntry[]): Post[] {
	return entries.flatMap(({ slug, body, data }) =>
		data.title && data.pubDate instanceof Date
			? [{ slug, body, title: data.title, pubDate: data.pubDate }]
			: [],
	);
}

export function latestPosts(
	posts: readonly Post[],
	count: number,
	now: Date,
): Post[] {
	return posts
		.filter((p) => p.pubDate <= now)
		.sort((a, b) => b.pubDate.getTime() - a.pubDate.getTime())
		.slice(0, count);
}

export function readingMinutes(body: string): number {
	const words = body.split(/\s+/).filter(Boolean).length;
	return Math.max(1, Math.ceil(words / WORDS_PER_MINUTE));
}

const MONTHS = [
	"Jan",
	"Feb",
	"Mar",
	"Apr",
	"May",
	"Jun",
	"Jul",
	"Aug",
	"Sep",
	"Oct",
	"Nov",
	"Dec",
];

export function formatPostDate(d: Date): string {
	return `${String(d.getUTCDate()).padStart(2, "0")} ${
		MONTHS[d.getUTCMonth()]
	} ${d.getUTCFullYear()}`;
}
