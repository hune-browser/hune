import { BlogImage } from './BlogBody';

// A post in a list: the whole card is the link (the title carries it, the card extends it).
export function PostCard({ post, eager = false, level = 2 }) {
  const H = `h${level}`;
  return (
    <article className="b-card">
      <BlogImage id={post.cover} alt={post.coverAlt} className="b-card-img" eager={eager} />
      <div className="b-card-body">
        <p className="b-meta">
          <span>{post.tag}</span><span aria-hidden="true">·</span><span>{post.minutes} min read</span>
          {post.draft && <span className="b-draft">Draft</span>}
        </p>
        <H className="b-card-title"><a href={`/blog/${post.slug}`}>{post.title}</a></H>
        <p className="b-card-lead">{post.description}</p>
        <span className="b-more" aria-hidden="true">Read more <span>→</span></span>
      </div>
    </article>
  );
}
