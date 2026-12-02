
import { useEffect, useState } from "react";
import { supabase } from "./supabase";
import "./App.css";

const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

const pages = ["HOME", "TASKS", "GOALS", "HABITS", "HISTORY", "WEEKLY REVIEW"];

function formatDate(date) {
  if (!date) return "";
  return new Date(date + "T12:00:00").toLocaleDateString("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
  });
}

function mapTask(row) {
  return {
    id: row.id,
    title: row.title,
    done: row.is_completed ?? false,
    date: row.task_date,
  };
}

function mapGoal(row) {
  return {
    id: row.id,
    title: row.title,
    description: row.description || "",
    targetDate: row.target_date || "",
    progress: row.progress ?? 0,
    completed: row.is_completed ?? false,
  };
}

function mapHabit(row) {
  return {
    id: row.id,
    name: row.name,
    frequency: row.frequency || "daily",
  };
}

// Daily comfort quotes
// Add more verified member quotes to this collection anytime.
const comfortQuotes = [
  {
    quote: "Maybe I made a mistake yesterday, but yesterday's me is still me.",
    member: "RM",
  },
  {
    quote: "If I give up here, then I'm not the star of my life.",
    member: "V",
  },
  {
    quote: "Cherishing yourself, encouraging yourself and keeping yourself happy is the most important.",
    member: "Jin",
  },
  {
    quote: "I just want to believe in myself.",
    member: "DK",
  },
  {
    quote: "I'm convinced I can change for the better.",
    member: "THE 8",
  },
  {
    quote: "All the time up to now was leading to blossoming.",
    member: "Wonwoo",
  },
];

function App() {
  const [tasks, setTasks] = useState([]);
  const [goals, setGoals] = useState([]);
  const [habits, setHabits] = useState([]);
  const [completions, setCompletions] = useState([]);
  const [dataLoading, setDataLoading] = useState(true);
  const [dataError, setDataError] = useState("");

  const [activePage, setActivePage] = useState("HOME");
  const [selectedDate, setSelectedDate] = useState(today());
  const [newTask, setNewTask] = useState("");

  const [session, setSession] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [authError, setAuthError] = useState("");
  const [loginLoading, setLoginLoading] = useState(false);

  const [goalTitle, setGoalTitle] = useState("");
  const [goalDescription, setGoalDescription] = useState("");
  const [goalDate, setGoalDate] = useState("");

  const [habitName, setHabitName] = useState("");
  const [habitFrequency, setHabitFrequency] = useState("daily");

  // Authentication
  useEffect(() => {
    let mounted = true;

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, currentSession) => {
      if (mounted) setSession(currentSession);
    });

    supabase.auth.getSession().then(({ data, error }) => {
      if (!mounted) return;

      if (error) setAuthError(error.message);

      setSession(data?.session ?? null);
      setAuthLoading(false);
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, []);

  // Load cloud data
  useEffect(() => {
    let cancelled = false;

    async function loadUserData() {
      if (!session?.user?.id) {
        setTasks([]);
        setGoals([]);
        setHabits([]);
        setCompletions([]);
        setDataLoading(false);
        return;
      }

      setDataLoading(true);
      setDataError("");

      const userId = session.user.id;

      const [
        taskResult,
        goalResult,
        habitResult,
        completionResult,
      ] = await Promise.all([
        supabase
          .from("tasks")
          .select("*")
          .eq("user_id", userId)
          .order("task_date", { ascending: false })
          .order("created_at", { ascending: true }),

        supabase
          .from("goals")
          .select("*")
          .eq("user_id", userId)
          .order("created_at", { ascending: false }),

        supabase
          .from("habits")
          .select("*")
          .eq("user_id", userId)
          .order("created_at", { ascending: true }),

        supabase
          .from("habit_completions")
          .select("*")
          .eq("user_id", userId),
      ]);

      if (cancelled) return;

      const firstError =
        taskResult.error ||
        goalResult.error ||
        habitResult.error ||
        completionResult.error;

      if (firstError) {
        setDataError(firstError.message);
        setDataLoading(false);
        return;
      }

      let cloudTasks = taskResult.data || [];

      // One-time migration from old local storage
      if (cloudTasks.length === 0) {
        try {
          const saved = localStorage.getItem("little-day-tasks");

          if (saved) {
            const oldTasks = JSON.parse(saved);

            if (Array.isArray(oldTasks) && oldTasks.length) {
              const rows = oldTasks
                .filter((t) => t?.title)
                .map((t) => ({
                  user_id: userId,
                  title: t.title,
                  description: null,
                  task_date: t.date || today(),
                  is_completed: Boolean(t.done),
                }));

              if (rows.length) {
                const migrated = await supabase
                  .from("tasks")
                  .insert(rows)
                  .select("*");

                if (migrated.error) throw migrated.error;

                cloudTasks = migrated.data || [];
              }
            }
          }
        } catch (error) {
          if (cancelled) return;

          setDataError(
            `Your previous tasks could not be migrated: ${error.message}`
          );
        }
      }

      if (cancelled) return;

      setTasks(cloudTasks.map(mapTask));
      setGoals((goalResult.data || []).map(mapGoal));
      setHabits((habitResult.data || []).map(mapHabit));
      setCompletions(completionResult.data || []);

      setDataLoading(false);
    }

    loadUserData();

    return () => {
      cancelled = true;
    };
  }, [session?.user?.id]);

  // Login
  async function handleLogin(e) {
    e.preventDefault();

    if (!email.trim() || !password) {
      return setAuthError("Please enter your email and password.");
    }

    setAuthError("");
    setLoginLoading(true);

    const { error } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    });

    if (error) setAuthError(error.message);

    setLoginLoading(false);
    setPassword("");
  }

  // Logout
  async function handleLogout() {
    const { error } = await supabase.auth.signOut();

    if (error) setDataError(error.message);
  }

  // Add task
  async function addTask(e) {
    e.preventDefault();

    if (!newTask.trim() || !session?.user?.id) return;

    const { data, error } = await supabase
      .from("tasks")
      .insert({
        user_id: session.user.id,
        title: newTask.trim(),
        task_date: selectedDate,
        is_completed: false,
        description: null,
      })
      .select("*")
      .single();

    if (error) return setDataError(error.message);

    setTasks((previous) => [...previous, mapTask(data)]);
    setNewTask("");
    setDataError("");
  }

  // Complete task
  async function toggleTask(id) {
    const task = tasks.find((t) => t.id === id);

    if (!task) return;

    const { data, error } = await supabase
      .from("tasks")
      .update({
        is_completed: !task.done,
        updated_at: new Date().toISOString(),
      })
      .eq("id", id)
      .eq("user_id", session.user.id)
      .select("*")
      .single();

    if (error) return setDataError(error.message);

    setTasks((previous) =>
      previous.map((t) => (t.id === id ? mapTask(data) : t))
    );
  }

  // Delete task
  async function deleteTask(id) {
    const { error } = await supabase
      .from("tasks")
      .delete()
      .eq("id", id)
      .eq("user_id", session.user.id);

    if (error) return setDataError(error.message);

    setTasks((previous) => previous.filter((t) => t.id !== id));
  }

  // Add goal
  async function addGoal(e) {
    e.preventDefault();

    if (!goalTitle.trim()) return;

    const { data, error } = await supabase
      .from("goals")
      .insert({
        user_id: session.user.id,
        title: goalTitle.trim(),
        description: goalDescription.trim() || null,
        target_date: goalDate || null,
      })
      .select("*")
      .single();

    if (error) return setDataError(error.message);

    setGoals((previous) => [mapGoal(data), ...previous]);

    setGoalTitle("");
    setGoalDescription("");
    setGoalDate("");
    setDataError("");
  }

  // Update goal
  async function updateGoal(id, changes) {
    const dbChanges = {};

    if ("progress" in changes) {
      dbChanges.progress = changes.progress;
    }

    if ("completed" in changes) {
      dbChanges.is_completed = changes.completed;

      if (changes.completed) {
        dbChanges.progress = 100;
      }
    }

    dbChanges.updated_at = new Date().toISOString();

    const { data, error } = await supabase
      .from("goals")
      .update(dbChanges)
      .eq("id", id)
      .eq("user_id", session.user.id)
      .select("*")
      .single();

    if (error) return setDataError(error.message);

    setGoals((previous) =>
      previous.map((g) => (g.id === id ? mapGoal(data) : g))
    );
  }

  // Delete goal
  async function deleteGoal(id) {
    const { error } = await supabase
      .from("goals")
      .delete()
      .eq("id", id)
      .eq("user_id", session.user.id);

    if (error) return setDataError(error.message);

    setGoals((previous) => previous.filter((g) => g.id !== id));
  }

  // Add habit
  async function addHabit(e) {
    e.preventDefault();

    if (!habitName.trim()) return;

    const { data, error } = await supabase
      .from("habits")
      .insert({
        user_id: session.user.id,
        name: habitName.trim(),
        frequency: habitFrequency,
      })
      .select("*")
      .single();

    if (error) return setDataError(error.message);

    setHabits((previous) => [...previous, mapHabit(data)]);

    setHabitName("");
    setHabitFrequency("daily");
    setDataError("");
  }

  // Delete habit
  async function deleteHabit(id) {
    const { error } = await supabase
      .from("habits")
      .delete()
      .eq("id", id)
      .eq("user_id", session.user.id);

    if (error) return setDataError(error.message);

    setHabits((previous) => previous.filter((h) => h.id !== id));

    setCompletions((previous) =>
      previous.filter((c) => c.habit_id !== id)
    );
  }

  // Mark habit complete
  async function toggleHabit(habitId) {
    const date = today();

    const existing = completions.find(
      (c) => c.habit_id === habitId && c.completion_date === date
    );

    const nextCompleted = !existing?.completed;

    const { data, error } = await supabase
      .from("habit_completions")
      .upsert(
        {
          habit_id: habitId,
          user_id: session.user.id,
          completion_date: date,
          completed: nextCompleted,
        },
        { onConflict: "habit_id,completion_date" }
      )
      .select("*")
      .single();

    if (error) return setDataError(error.message);

    setCompletions((previous) => [
      ...previous.filter(
        (c) =>
          !(c.habit_id === habitId && c.completion_date === date)
      ),
      data,
    ]);
  }

  // Task calculations
  const dailyTasks = tasks.filter(
    (task) => task.date === selectedDate
  );

  const completed = dailyTasks.filter((task) => task.done).length;

  const percentage = dailyTasks.length
    ? Math.round((completed / dailyTasks.length) * 100)
    : 0;

  const sortedDates = [
    ...new Set(tasks.map((task) => task.date)),
  ]
    .filter(Boolean)
    .sort((a, b) => b.localeCompare(a));

  // Weekly calculations
  const weeklyTasks = tasks.filter((task) => {
    const d = new Date(task.date + "T12:00:00");
    const now = new Date(today() + "T12:00:00");

    const start = new Date(now);
    start.setDate(now.getDate() - 6);

    return d >= start && d <= now;
  });

  const weeklyCompleted = weeklyTasks.filter(
    (task) => task.done
  ).length;

  const weeklyPercentage = weeklyTasks.length
    ? Math.round(
        (weeklyCompleted / weeklyTasks.length) * 100
      )
    : 0;

  // Loading screen
  if (authLoading) {
    return (
      <AuthShell>
        <h1>little.day ♡</h1>
        <p>Preparing your little happy place...</p>
        ✿
      </AuthShell>
    );
  }

  // Login screen
  if (!session) {
    return (
      <AuthShell>
        <form onSubmit={handleLogin} style={authCardStyle}>
          <div style={{ fontSize: 38, color: "#bd8295" }}>✿</div>

          <h1 style={{ color: "#a66f82", marginBottom: 5 }}>
            little.day ♡
          </h1>

          <p style={{ color: "#8c7880", marginBottom: 25 }}>
            Welcome back, sunshine!
          </p>

          <input
            type="email"
            placeholder="Your email address"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
            style={authInputStyle}
          />

          <input
            type="password"
            placeholder="Your password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
            style={authInputStyle}
          />

          {authError && (
            <p style={{ color: "#c04c65", fontSize: 13 }}>
              {authError}
            </p>
          )}

          <button
            type="submit"
            disabled={loginLoading}
            style={authButtonStyle}
          >
            {loginLoading
              ? "PLEASE WAIT..."
              : "OPEN MY LITTLE SPACE ♡"}
          </button>

          <p
            style={{
              color: "#aa929a",
              fontSize: 12,
              marginTop: 20,
            }}
          >
            a little progress every day ♡
          </p>
        </form>
      </AuthShell>
    );
  }

  // Data loading screen
  if (dataLoading) {
    return (
      <AuthShell>
        <h1>little.day ♡</h1>
        <p>Loading your cloud-saved plans...</p>
        ✿
      </AuthShell>
    );
  }

  return (
    <main className="desktop">
      <div className="browser-window">

        <header className="browser-top">
          <div className="window-dots">
            <span />
            <span />
            <span />
          </div>

          <span className="browser-title">little.day ♡</span>
        </header>

        <div className="browser-toolbar">
          <span className="browser-arrow">‹</span>
          <span className="browser-arrow">›</span>

          <div className="address-bar">
            <span className="search-icon">⌕</span>
            <span>little.day / my-happy-place</span>
          </div>

          <span className="refresh-icon">↻</span>
        </div>

        <section className="paper">

          <div className="page-heading">
            <h1>✿ TO-DO LIST ✿</h1>
            <p>a little progress every day ♡</p>
          </div>

          <nav className="navigation">
            {pages.map((page) => (
              <button
                key={page}
                className={
                  activePage === page
                    ? "nav-button active"
                    : "nav-button"
                }
                onClick={() => setActivePage(page)}
              >
                {page}
              </button>
            ))}
          </nav>

          <div className="content">

            {dataError && (
              <p className="data-error">♡ {dataError}</p>
            )}

            {/* HOME */}
            {activePage === "HOME" && (
              <>
                <HomeDashboard
                  tasks={tasks}
                  goals={goals}
                  habits={habits}
                  completions={completions}
                />

                <TaskSection
                  tasks={dailyTasks}
                  selectedDate={selectedDate}
                  setSelectedDate={setSelectedDate}
                  toggleTask={toggleTask}
                  deleteTask={deleteTask}
                  addTask={addTask}
                  newTask={newTask}
                  setNewTask={setNewTask}
                />
              </>
            )}

            {/* TASKS */}
            {activePage === "TASKS" && (
              <TaskSection
                tasks={dailyTasks}
                selectedDate={selectedDate}
                setSelectedDate={setSelectedDate}
                toggleTask={toggleTask}
                deleteTask={deleteTask}
                addTask={addTask}
                newTask={newTask}
                setNewTask={setNewTask}
              />
            )}

            {/* HISTORY */}
            {activePage === "HISTORY" && (
              <HistoryPage
                tasks={tasks}
                dates={sortedDates}
                setSelectedDate={setSelectedDate}
                setActivePage={setActivePage}
              />
            )}

            {/* GOALS */}
            {activePage === "GOALS" && (
              <GoalsPage
                goals={goals}
                addGoal={addGoal}
                goalTitle={goalTitle}
                setGoalTitle={setGoalTitle}
                goalDescription={goalDescription}
                setGoalDescription={setGoalDescription}
                goalDate={goalDate}
                setGoalDate={setGoalDate}
                updateGoal={updateGoal}
                deleteGoal={deleteGoal}
              />
            )}

            {/* HABITS */}
            {activePage === "HABITS" && (
              <HabitsPage
                habits={habits}
                completions={completions}
                addHabit={addHabit}
                habitName={habitName}
                setHabitName={setHabitName}
                habitFrequency={habitFrequency}
                setHabitFrequency={setHabitFrequency}
                toggleHabit={toggleHabit}
                deleteHabit={deleteHabit}
              />
            )}

            {/* WEEKLY REVIEW */}
            {activePage === "WEEKLY REVIEW" && (
              <div className="weekly-card">
                <p className="eyebrow">YOUR LAST 7 DAYS</p>

                <h2>Weekly progress ♡</h2>

                <ProgressCard
                  completed={weeklyCompleted}
                  total={weeklyTasks.length}
                  percentage={weeklyPercentage}
                />

                <p>
                  You completed {weeklyCompleted} out of{" "}
                  {weeklyTasks.length} tasks in the last seven days.
                </p>

                <p className="small-note">
                  Your little steps add up. Keep going! ♡
                </p>
              </div>
            )}

          </div>

          <footer className="paper-footer">
            made with ♡ and a little bit of magic
          </footer>

          <div style={{ textAlign: "center", padding: 12 }}>
            <button
              onClick={handleLogout}
              style={{
                border: "none",
                background: "transparent",
                color: "#a98b96",
                cursor: "pointer",
                fontSize: 12,
              }}
            >
              Sign out
            </button>
          </div>

        </section>
      </div>
    </main>
  );
}

// HOME DASHBOARD
function HomeDashboard({ tasks, goals, habits, completions }) {
  const now = new Date();
  const hour = now.getHours();

  const greeting =
    hour >= 5 && hour < 12
      ? "Good morning, sunshine! ☀"
      : hour >= 12 && hour < 17
      ? "Good afternoon, lovely! 🌷"
      : hour >= 17 && hour < 21
      ? "Good evening, beautiful! 🌙"
      : "It's time to slow down, sweetheart. ✨";

  const dateText = now.toLocaleDateString("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
  });

  // Change quote once every calendar day.
  const dayNumber = Math.floor(
    Date.UTC(
      now.getFullYear(),
      now.getMonth(),
      now.getDate()
    ) / 86400000
  );

  const dailyQuote =
    comfortQuotes[dayNumber % comfortQuotes.length];

  const date = today();

  const todaysTasks = tasks.filter(
    (task) => task.date === date
  );

  const completedTasks = todaysTasks.filter(
    (task) => task.done
  ).length;

  const taskPercentage = todaysTasks.length
    ? Math.round(
        (completedTasks / todaysTasks.length) * 100
      )
    : 0;

  const completedGoals = goals.filter(
    (goal) => goal.completed || goal.progress === 100
  ).length;

  const goalPercentage = goals.length
    ? Math.round(
        goals.reduce(
          (sum, goal) =>
            sum + (goal.completed ? 100 : goal.progress),
          0
        ) / goals.length
      )
    : 0;

  const completedHabits = habits.filter((habit) =>
    completions.some(
      (completion) =>
        completion.habit_id === habit.id &&
        completion.completion_date === date &&
        completion.completed
    )
  ).length;

  return (
    <section className="home-dashboard">

      {/* Greeting and date */}
      <div className="welcome">
        <div>
          <p className="eyebrow">
            YOUR LITTLE CORNER OF THE INTERNET
          </p>

          <h2>{greeting}</h2>

          <p className="home-date">🌷 {dateText}</p>
        </div>

        <span className="flower">✿</span>
      </div>

      {/* Daily task progress */}
      <section className="progress-card home-progress">
        <div className="section-title">
          <h3>MY LITTLE PROGRESS</h3>
          <span>♡</span>
        </div>

        <div className="progress-info">
          <strong>{taskPercentage}%</strong>

          <span>
            {completedTasks} of {todaysTasks.length} tasks completed today
          </span>
        </div>

        <div className="progress-track animated-progress-track">
          <div
            className="progress-fill animated-progress-fill"
            style={{ width: `${taskPercentage}%` }}
          />
        </div>

        <p className="encouragement">
          {todaysTasks.length === 0
            ? "A fresh page, a fresh start. Add a little plan! ♡"
            : taskPercentage === 100
            ? "You did it! I'm so proud of you! ♡"
            : "You're doing better than you think. One step at a time! ♡"}
        </p>
      </section>

      {/* Goals and habits summary */}
      <div className="home-summary-grid">

        <article className="home-summary-card goals-summary">
          <div className="summary-icon">⭐</div>

          <p className="summary-label">MY LITTLE GOALS</p>

          <h3>
            {completedGoals} / {goals.length}
          </h3>

          <p>goals achieved</p>

          <div className="summary-track">
            <div
              className="summary-fill"
              style={{ width: `${goalPercentage}%` }}
            />
          </div>

          <small>{goalPercentage}% overall progress</small>
        </article>

        <article className="home-summary-card habits-summary">
          <div className="summary-icon">🌱</div>

          <p className="summary-label">MY LITTLE HABITS</p>

          <h3>
            {completedHabits} / {habits.length}
          </h3>

          <p>habits completed today</p>

          <div className="summary-track">
            <div
              className="summary-fill"
              style={{
                width: `${
                  habits.length
                    ? (completedHabits / habits.length) * 100
                    : 0
                }%`,
              }}
            />
          </div>

          <small>
            {habits.length === 0
              ? "Start a lovely routine ♡"
              : "Every little habit counts!"}
          </small>
        </article>

      </div>

      {/* Daily comfort quote */}
      <section className="daily-quote-card">
        <div className="quote-decoration">
          ✧･ﾟ: *✧･ﾟ:*
        </div>

        <p className="quote-eyebrow">
          A LITTLE LOVE FOR TODAY ♡
        </p>

        <div className="quote-sparkle">“</div>

        <blockquote>{dailyQuote.quote}</blockquote>

        <p className="quote-member">
          — {dailyQuote.member}
        </p>

        <div className="quote-bottom">♡ ✿ ♡</div>
      </section>

    </section>
  );
}

// PROGRESS CARD
function ProgressCard({ completed, total, percentage }) {
  return (
    <section className="progress-card">
      <div className="section-title">
        <h3>MY LITTLE PROGRESS</h3>
        <span>✧</span>
      </div>

      <div className="progress-info">
        <strong>{percentage}%</strong>
        <span>
          {completed} of {total} tasks completed
        </span>
      </div>

      <div className="progress-track">
        <div
          className="progress-fill"
          style={{ width: `${percentage}%` }}
        />
      </div>

      <p className="encouragement">
        {percentage === 100 && total > 0
          ? "You did it! So proud of you! ♡"
          : "Every little step counts. Keep going! ♡"}
      </p>
    </section>
  );
}

// TASKS
function TaskSection({
  tasks,
  selectedDate,
  setSelectedDate,
  toggleTask,
  deleteTask,
  addTask,
  newTask,
  setNewTask,
}) {
  return (
    <section className="task-section">
      <div className="section-title">
        <h3>✿ MY LITTLE PLANS</h3>
        <span>♡</span>
      </div>

      <label className="date-label" htmlFor="task-date">
        SELECT A DATE ✿
      </label>

      <input
        id="task-date"
        className="date-picker"
        type="date"
        value={selectedDate}
        onChange={(e) => setSelectedDate(e.target.value)}
      />

      <p className="selected-date-text">
        {formatDate(selectedDate)}
      </p>

      <form className="add-task-form" onSubmit={addTask}>
        <input
          value={newTask}
          onChange={(e) => setNewTask(e.target.value)}
          placeholder="What would you like to do?"
          aria-label="New task"
        />

        <button type="submit">+ ADD</button>
      </form>

      <div className="task-list">
        {tasks.length === 0 ? (
          <p className="empty-message">
            No tasks for this date. Add a little plan above! ✿
          </p>
        ) : (
          tasks.map((task) => (
            <div className="task-item" key={task.id}>
              <button
                className={
                  task.done
                    ? "task-check checked"
                    : "task-check"
                }
                onClick={() => toggleTask(task.id)}
                aria-label={
                  task.done ? "Mark incomplete" : "Mark complete"
                }
              >
                {task.done ? "✓" : ""}
              </button>

              <span
                className={
                  task.done
                    ? "task-text completed"
                    : "task-text"
                }
              >
                {task.title}
              </span>

              <button
                className="delete-task"
                onClick={() => deleteTask(task.id)}
                aria-label="Delete task"
              >
                ×
              </button>
            </div>
          ))
        )}
      </div>
    </section>
  );
}

// GOALS
function GoalsPage({
  goals,
  addGoal,
  goalTitle,
  setGoalTitle,
  goalDescription,
  setGoalDescription,
  goalDate,
  setGoalDate,
  updateGoal,
  deleteGoal,
}) {
  return (
    <section className="tracker-page">
      <p className="eyebrow">
        YOUR DREAMS, ONE STEP AT A TIME
      </p>

      <h2>My little goals ☆</h2>

      <form className="tracker-form" onSubmit={addGoal}>
        <input
          value={goalTitle}
          onChange={(e) => setGoalTitle(e.target.value)}
          placeholder="What do you want to achieve?"
          required
        />

        <textarea
          value={goalDescription}
          onChange={(e) => setGoalDescription(e.target.value)}
          placeholder="Add a little description (optional)"
          rows="2"
        />

        <label>
          Target date
          <input
            type="date"
            value={goalDate}
            onChange={(e) => setGoalDate(e.target.value)}
          />
        </label>

        <button type="submit">+ ADD GOAL</button>
      </form>

      {goals.length === 0 ? (
        <p className="empty-message">
          Your dreams will appear here. Add your first goal! ♡
        </p>
      ) : (
        <div className="tracker-list">
          {goals.map((goal) => (
            <article className="tracker-item" key={goal.id}>
              <div className="tracker-item-heading">
                <div>
                  <h3>{goal.title}</h3>

                  {goal.description && (
                    <p>{goal.description}</p>
                  )}

                  {goal.targetDate && (
                    <small>
                      Target: {formatDate(goal.targetDate)}
                    </small>
                  )}
                </div>

                <button
                  className="delete-task"
                  onClick={() => deleteGoal(goal.id)}
                  aria-label="Delete goal"
                >
                  ×
                </button>
              </div>

              <div className="goal-progress-label">
                <span>Progress</span>

                <strong>
                  {goal.completed ? 100 : goal.progress}%
                </strong>
              </div>

              <input
                className="goal-slider"
                type="range"
                min="0"
                max="100"
                step="5"
                value={goal.completed ? 100 : goal.progress}
                onChange={(e) =>
                  updateGoal(goal.id, {
                    progress: Number(e.target.value),
                    completed: Number(e.target.value) === 100,
                  })
                }
              />

              <label className="goal-complete">
                <input
                  type="checkbox"
                  checked={goal.completed}
                  onChange={(e) =>
                    updateGoal(goal.id, {
                      completed: e.target.checked,
                    })
                  }
                />
                Mark as achieved ♡
              </label>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}

// HABITS
function HabitsPage({
  habits,
  completions,
  addHabit,
  habitName,
  setHabitName,
  habitFrequency,
  setHabitFrequency,
  toggleHabit,
  deleteHabit,
}) {
  const date = today();

  return (
    <section className="tracker-page">
      <p className="eyebrow">
        SMALL ACTIONS, LOVELY ROUTINES
      </p>

      <h2>My little habits ♡</h2>

      <p className="history-intro">
        {formatDate(date)} — show up for yourself today.
      </p>

      <form
        className="tracker-form habit-form"
        onSubmit={addHabit}
      >
        <input
          value={habitName}
          onChange={(e) => setHabitName(e.target.value)}
          placeholder="A habit you want to build..."
          required
        />

        <select
          value={habitFrequency}
          onChange={(e) => setHabitFrequency(e.target.value)}
        >
          <option value="daily">Every day</option>
          <option value="weekly">Every week</option>
        </select>

        <button type="submit">+ ADD HABIT</button>
      </form>

      {habits.length === 0 ? (
        <p className="empty-message">
          Your habit journey starts with one tiny step! ✿
        </p>
      ) : (
        <div className="tracker-list">
          {habits.map((habit) => {
            const doneToday = completions.some(
              (c) =>
                c.habit_id === habit.id &&
                c.completion_date === date &&
                c.completed
            );

            const history = completions
              .filter(
                (c) => c.habit_id === habit.id && c.completed
              )
              .map((c) => c.completion_date)
              .sort();

            const streak = calculateStreak(history);

            return (
              <article
                className="tracker-item habit-item"
                key={habit.id}
              >
                <div className="tracker-item-heading">
                  <div>
                    <h3>{habit.name}</h3>

                    <small>
                      {habit.frequency === "daily"
                        ? "Daily habit"
                        : "Weekly habit"}{" "}
                      · {streak} day streak ♡
                    </small>
                  </div>

                  <button
                    className="delete-task"
                    onClick={() => deleteHabit(habit.id)}
                    aria-label="Delete habit"
                  >
                    ×
                  </button>
                </div>

                <button
                  className={
                    doneToday
                      ? "habit-done-button done"
                      : "habit-done-button"
                  }
                  onClick={() => toggleHabit(habit.id)}
                >
                  {doneToday
                    ? "✓ DONE FOR TODAY"
                    : "MARK TODAY COMPLETE"}
                </button>

                <div className="habit-history">
                  <span>Recent activity:</span>

                  {history
                    .slice(-7)
                    .reverse()
                    .map((d) => (
                      <span
                        className="habit-day"
                        key={d}
                        title={d}
                      >
                        {d.slice(5)}
                      </span>
                    ))}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}

// HABIT STREAK
function calculateStreak(dates) {
  const completedDates = new Set(dates);

  let cursor = new Date(today() + "T12:00:00");

  if (!completedDates.has(today())) {
    cursor.setDate(cursor.getDate() - 1);
  }

  let streak = 0;

  while (
    completedDates.has(
      `${cursor.getFullYear()}-${String(
        cursor.getMonth() + 1
      ).padStart(2, "0")}-${String(
        cursor.getDate()
      ).padStart(2, "0")}`
    )
  ) {
    streak++;
    cursor.setDate(cursor.getDate() - 1);
  }

  return streak;
}

// HISTORY
function HistoryPage({
  tasks,
  dates,
  setSelectedDate,
  setActivePage,
}) {
  return (
    <section className="history-section">
      <p className="eyebrow">YOUR LITTLE MEMORIES</p>

      <h2>Task history ♡</h2>

      <p className="history-intro">
        Every little thing you've worked on, saved by date.
      </p>

      {dates.length === 0 ? (
        <p className="empty-message">
          Your history is waiting to begin! ✿
        </p>
      ) : (
        dates.map((date) => {
          const dayTasks = tasks.filter(
            (task) => task.date === date
          );

          const done = dayTasks.filter(
            (task) => task.done
          ).length;

          return (
            <div className="history-day" key={date}>
              <div className="history-day-heading">
                <div>
                  <h3>{formatDate(date)}</h3>
                  <span>
                    {done}/{dayTasks.length} completed
                  </span>
                </div>

                <button
                  className="view-day-button"
                  onClick={() => {
                    setSelectedDate(date);
                    setActivePage("TASKS");
                  }}
                >
                  VIEW DAY
                </button>
              </div>

              <div className="history-task-list">
                {dayTasks.map((task) => (
                  <div
                    className="history-task"
                    key={task.id}
                  >
                    <span>{task.done ? "✓" : "○"}</span>

                    <span
                      className={
                        task.done
                          ? "task-text completed"
                          : "task-text"
                      }
                    >
                      {task.title}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          );
        })
      )}
    </section>
  );
}

// LOGIN STYLES
const authPageStyle = {
  minHeight: "100vh",
  display: "flex",
  justifyContent: "center",
  alignItems: "center",
  background: "#f8edf0",
  padding: 20,
  boxSizing: "border-box",
};

const authCardStyle = {
  width: "100%",
  maxWidth: 420,
  background: "#fffaf9",
  padding: "40px 30px",
  borderRadius: 18,
  boxShadow: "0 8px 30px rgba(150, 100, 120, 0.12)",
  textAlign: "center",
  boxSizing: "border-box",
};

const authInputStyle = {
  width: "100%",
  padding: 13,
  marginBottom: 14,
  border: "1px solid #ead6dc",
  borderRadius: 9,
  background: "#fff",
  boxSizing: "border-box",
  fontSize: 14,
  outlineColor: "#bd8295",
};

const authButtonStyle = {
  width: "100%",
  padding: 14,
  marginTop: 8,
  border: "none",
  borderRadius: 9,
  background: "#bd8295",
  color: "#fff",
  fontWeight: 600,
  cursor: "pointer",
  letterSpacing: "0.5px",
};

// AUTH SHELL
function AuthShell({ children }) {
  return (
    <div style={authPageStyle}>
      <div style={authCardStyle}>{children}</div>
    </div>
  );
}

export default App;
