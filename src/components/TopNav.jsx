import { Link } from "react-router-dom";
import { useApp } from "../lib/context.js";
import { Avatar, Button } from "./ui.jsx";

export default function TopNav({ children }) {
  const { user, signIn, signOut, mode } = useApp();
  return (
    <header className="topnav">
      <Link to="/" className="brand">
        <span className="brand-mark">◎◎</span> OpenVows
      </Link>
      <nav className="topnav-links">
        {children}
        {user ? (
          <>
            <Link className="btn btn-ghost" to="/app">My weddings</Link>
            <span className="topnav-user" title={user.email}>
              <Avatar name={user.displayName} photo={user.photoURL} size={30} />
            </span>
            {mode !== "local" && <Button variant="ghost" small icon="logout" onClick={signOut} aria-label="Sign out" />}
          </>
        ) : (
          <Button variant="ghost" onClick={signIn}>Sign in</Button>
        )}
      </nav>
    </header>
  );
}
