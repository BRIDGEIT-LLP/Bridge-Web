"use client";

function timeOfDayGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

/** S10 Home header — personalized greeting (the design's "Good afternoon, Priya"
 *  treatment). Notifications live in the navbar bell, not here. */
export function HomeGreetingHeader({ firstName }: { firstName: string }) {
  return (
    <div className="mb-6">
      <h1 className="font-headline text-xl font-extrabold tracking-[-0.02em] text-on-surface sm:text-2xl md:text-3xl">
        {timeOfDayGreeting()}{firstName ? `, ${firstName}` : ""}
      </h1>
    </div>
  );
}
