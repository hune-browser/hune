import { headerSvg } from './blogArt';

// A post in a list: the whole card is one link. One border, the illustration flush at the top.
// `featured` (the latest post on the index) lays the illustration beside the text on a wide screen.
export function PostCard({ post, level = 2, featured = false }) {
  const H = `h${level}`;
  return (
    <a className={featured ? 'b-card b-card-featured' : 'b-card'} href={`/blog/${post.slug}`}>
      <div className="b-art" role="img" aria-label={post.alt} dangerouslySetInnerHTML={{ __html: headerSvg(post.motif, post.tag, 'page', !featured) }} />
      <div className="b-card-body">
        <p className="b-meta">
          {featured && <><span className="b-latest">Latest</span><span aria-hidden="true">·</span></>}
          <span>{post.minutes} min read</span><span aria-hidden="true">·</span><time dateTime={post.date}>{shortDate(post.date)}</time>
          {post.draft && <span className="b-draft">Draft</span>}
        </p>
        <H className="b-card-title">{post.title}</H>
        <p className="b-card-lead">{post.description}</p>
        {featured && <span className="b-read" aria-hidden="true">Read the post <span>→</span></span>}
      </div>
    </a>
  );
}

const shortDate = (d) => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
