import { CalendarDays, Check } from "lucide-react";
import "./LoginPreview.css";

// Invented tasks for the picture. They only show what TaskFlow looks like.
const EXAMPLE_TASKS = [
  { title: "Water the plants", time: "8:00 AM", isDone: true },
  { title: "Reply to Meera", time: "11:30 AM", isDone: true },
  { title: "Pack for the trip", time: "4:00 PM", isDone: false },
  { title: "Dinner with Arjun", time: "7:30 PM", isDone: false },
];

// The left side of the login page: the headline and a small picture of the app.
// Everything below the headline is decoration, so screen readers skip it.
function LoginPreview() {
  return (
    <div className="login-preview">
      {/* The check mark of the TaskFlow icon, drawn very large behind the cards. */}
      <svg className="login-preview__mark" viewBox="8.75 10.5 14.5 10.75" aria-hidden="true">
        <path d="M8.75 16.75l4.5 4.5c2.9-4.6 6.1-8.3 10-10.75" pathLength="1" />
      </svg>

      <p className="login-preview__headline">Make room for what matters.</p>

      <div className="login-preview__scene" aria-hidden="true">
        <div className="login-preview__card login-preview__card--today">
          <div className="login-preview__today">
            <strong>Today</strong>
            <span>2 of 4 done</span>
          </div>
          <div className="login-preview__meter">
            <span className="login-preview__meter-fill" />
          </div>

          {EXAMPLE_TASKS.map((task) => (
            <div
              key={task.title}
              className={`login-preview__task ${task.isDone ? "login-preview__task--done" : ""}`}
            >
              <span className="login-preview__circle">
                {task.isDone && <Check size={14} strokeWidth={3} />}
              </span>
              <span className="login-preview__title">{task.title}</span>
              <span className="login-preview__time">{task.time}</span>
            </div>
          ))}
        </div>

        {/* Shows how TaskFlow recognizes a date while the user types. */}
        <div className="login-preview__card login-preview__card--typed">
          <p>
            Call mum <mark>tomorrow 5pm</mark>
          </p>
          <p className="login-preview__due">
            <CalendarDays size={16} />
            Tomorrow, 5:00 PM
          </p>
        </div>
      </div>
    </div>
  );
}

export default LoginPreview;
