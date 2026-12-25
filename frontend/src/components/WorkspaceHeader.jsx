import { useState } from "react";
import { Pencil } from "lucide-react";
import ProgressRing from "./ProgressRing.jsx";
import { formatLongDate, getGreeting } from "../utils/dateUtils.js";
import "./WorkspaceHeader.css";

const NAME_MAX_LENGTH = 40;

// The top of the workspace: greeting, today's date, daily progress and statistics.
function WorkspaceHeader({ now, userName, onChangeUserName, todayProgress, stats }) {
  const [isEditingName, setIsEditingName] = useState(false);
  const [nameDraft, setNameDraft] = useState(userName);

  function startEditingName() {
    setNameDraft(userName);
    setIsEditingName(true);
  }

  function saveName() {
    onChangeUserName(nameDraft.trim().slice(0, NAME_MAX_LENGTH));
    setIsEditingName(false);
  }

  function handleNameKeyDown(event) {
    if (event.key === "Enter") {
      saveName();
    }
    if (event.key === "Escape") {
      setIsEditingName(false);
    }
  }

  // Text under the progress ring.
  let progressText = "Nothing due today";
  if (todayProgress.total > 0) {
    progressText = `${todayProgress.completed} of ${todayProgress.total} done today`;
  }

  return (
    <header className="workspace-header">
      <div className="workspace-header__intro">
        <p className="workspace-header__date">{formatLongDate(now)}</p>

        {isEditingName && (
          <div className="workspace-header__greeting">
            <span>{getGreeting(now)},</span>
            <input
              className="workspace-header__name-input"
              value={nameDraft}
              onChange={(event) => setNameDraft(event.target.value)}
              onBlur={saveName}
              onKeyDown={handleNameKeyDown}
              maxLength={NAME_MAX_LENGTH}
              placeholder="Your name"
              aria-label="Your name"
              autoFocus
            />
          </div>
        )}

        {!isEditingName && (
          <h1 className="workspace-header__greeting">
            {userName ? `${getGreeting(now)}, ${userName}` : getGreeting(now)}
            <button
              type="button"
              className="workspace-header__name-button"
              onClick={startEditingName}
              aria-label={userName ? "Change your name" : "Add your name"}
              title={userName ? "Change your name" : "Add your name"}
            >
              {!userName && <span className="workspace-header__name-hint">Add your name</span>}
              <Pencil size={13} aria-hidden="true" />
            </button>
          </h1>
        )}
      </div>

      <div className="workspace-header__summary">
        <div className="workspace-header__progress">
          <ProgressRing
            percentage={todayProgress.percentage}
            label="Today's progress"
            size={48}
            strokeWidth={4.5}
          />
          <div className="workspace-header__progress-text">
            <span className="workspace-header__progress-title">Daily progress</span>
            <span className="workspace-header__progress-detail">{progressText}</span>
          </div>
        </div>

        <dl className="workspace-header__stats">
          <StatItem label="Total" value={stats ? stats.totalTasks : null} />
          <StatItem label="In progress" value={stats ? stats.inProgressTasks : null} />
          <StatItem
            label="Overdue"
            value={stats ? stats.overdueTasks : null}
            isAlert={stats !== null && stats.overdueTasks > 0}
          />
          <StatItem
            label="Completed"
            value={stats ? `${stats.completionPercentage}%` : null}
          />
        </dl>
      </div>
    </header>
  );
}

// One number in the statistics row. Shows a skeleton while stats are loading.
function StatItem({ label, value, isAlert = false }) {
  return (
    <div className="stat-item" data-alert={isAlert}>
      <dt className="stat-item__label">{label}</dt>
      <dd className="stat-item__value">
        {value === null && <span className="skeleton stat-item__skeleton" />}
        {value !== null && value}
      </dd>
    </div>
  );
}

export default WorkspaceHeader;
