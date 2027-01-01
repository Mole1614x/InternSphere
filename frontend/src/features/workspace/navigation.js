import {
  LayoutDashboard, ListTodo, Clock3, Layers3, FolderClosed, UserRound,
  Settings, UsersRound, Building2, CalendarCheck, ChartNoAxesCombined, Bell,
} from 'lucide-react';

export const internNav = [
  { title: 'Dashboard', path: '', icon: LayoutDashboard },
  { title: 'My Tasks', path: 'tasks', icon: ListTodo },
  { title: 'Work Hours', path: 'work-hours', icon: Clock3 },
  { title: 'Attendance', path: 'attendance', icon: CalendarCheck },
  { title: 'Assessments', path: 'assessments', icon: Layers3 },
  { title: 'Project Workspace', path: 'projects', icon: FolderClosed },
  { title: 'My Performance', path: 'performance', icon: ChartNoAxesCombined },
  { title: 'Notifications', path: 'notifications', icon: Bell },
  { title: 'Profile', path: 'profile', icon: UserRound },
  { title: 'Settings', path: 'settings', icon: Settings },
];

export const adminNav = [
  { title: 'Dashboard', path: '', icon: LayoutDashboard },
  { title: 'Interns', path: 'interns', icon: UsersRound },
  { title: 'Departments', path: 'departments', icon: Building2 },
  { title: 'Tasks', path: 'tasks', icon: ListTodo },
  { title: 'Work Hours', path: 'work-hours', icon: Clock3 },
  { title: 'Attendance', path: 'attendance', icon: CalendarCheck },
  { title: 'Assessments', path: 'assessments', icon: Layers3 },
  { title: 'Projects', path: 'projects', icon: FolderClosed },
  { title: 'Analytics', path: 'analytics', icon: ChartNoAxesCombined },
  { title: 'Notifications', path: 'notifications', icon: Bell },
  { title: 'Settings', path: 'settings', icon: Settings },
];

