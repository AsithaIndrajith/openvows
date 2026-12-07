import { Link } from "react-router-dom";

export default function NotFound({ message = "We couldn't find that page." }) {
  return (
    <div className="signin-page">
      <div className="signin-card">
        <div className="brand brand-lg"><span className="brand-mark">◎◎</span> OpenVows</div>
        <h1>Not found</h1>
        <p className="muted">{message}</p>
        <Link className="btn btn-primary" to="/">Go home</Link>
      </div>
    </div>
  );
}
