// Fictional, explicitly labelled design-preview fixtures. No real users, work
// records or assessment results are stored in the frontend or committed.
export const internPreview = {
  name: 'Alex',
  department: 'Artificial Intelligence',
  internship: { currentDay: 21, totalDays: 60, completedDays: 20 },
  work: { hours: 4.5, target: 8 },
  tasks: [
    { id: 1, title: 'Review data preprocessing results', status: 'Completed', period: 'Morning' },
    { id: 2, title: 'Train classification model', status: 'In Progress', period: 'Morning' },
    { id: 3, title: 'Prepare project documentation', status: 'Not Started', period: 'Evening' },
  ],
  next: { title: 'Demonstration – Assessment 02', milestone: 'Day 30', timing: 'In 9 days' },
};

export const adminPreview = {
  name: 'Administrator',
  departments: [
    { name: 'Artificial Intelligence', count: 12 },
    { name: 'Chip Design', count: 8 },
    { name: 'Quantum Computing', count: 6 },
    { name: 'Data Science', count: 10 },
    { name: 'Data Analytics', count: 7 },
    { name: 'Business Development', count: 5 },
  ],
  active: 38,
  present: 43,
  assignedTasks: 65,
  completedTasks: 47,
  actions: [
    { title: 'Assessments due soon', count: 4, destination: 'assessments' },
    { title: 'Project reviews pending', count: 6, destination: 'projects' },
    { title: 'Tasks with blockers', count: 3, destination: 'tasks' },
  ],
};
