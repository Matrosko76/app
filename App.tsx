import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Notifications from 'expo-notifications';
import { StatusBar } from 'expo-status-bar';
import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';

type Task = {
  id: string;
  title: string;
  subject: string;
  due: string;
  importance: 'Baja' | 'Media' | 'Alta';
  status: 'En proceso' | 'Pendiente' | 'Entregada';
};
type Subject = { id: string; name: string; absences: number; total: number; maxAbsences: number };
type Tab = 'Calendario' | 'Tareas' | 'Asistencia';
type ThemeMode = 'light' | 'dark' | 'custom';
type Palette = { id: string; name: string; accent: string; soft: string; canvas: string };
type Theme = {
  dark: boolean;
  bg: string;
  surface: string;
  surfaceAlt: string;
  text: string;
  muted: string;
  border: string;
  accent: string;
  accentSoft: string;
  green: string;
  yellow: string;
  red: string;
};

const STORAGE_KEY = 'clase-viva-v1';
const PALETTES: Palette[] = [
  { id: 'coral', name: 'Coral', accent: '#e85548', soft: '#fae9e6', canvas: '#f6f5f1' },
  { id: 'ocean', name: 'Océano', accent: '#3478b8', soft: '#e5f0fa', canvas: '#f2f6fa' },
  { id: 'forest', name: 'Bosque', accent: '#38815f', soft: '#e5f1e9', canvas: '#f3f6f1' },
  { id: 'lilac', name: 'Lila', accent: '#805db1', soft: '#efe8f7', canvas: '#f6f3f8' },
];
const WEEKDAYS = ['L', 'M', 'X', 'J', 'V', 'S', 'D'];
const MONTHS = [
  'enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio',
  'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre',
];
const EMPTY_TASKS: Task[] = [];
const EMPTY_SUBJECTS: Subject[] = [];

const localIso = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

const parseLocalDate = (value: string) => {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(year, month - 1, day, 12);
  return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day
    ? date
    : null;
};

const dateDistance = (value: string, from: Date) => {
  const target = parseLocalDate(value);
  if (!target) return 0;
  const targetUtc = Date.UTC(target.getFullYear(), target.getMonth(), target.getDate());
  const fromUtc = Date.UTC(from.getFullYear(), from.getMonth(), from.getDate());
  return Math.round((targetUtc - fromUtc) / 86_400_000);
};

const formatDate = (value: string) => {
  const date = parseLocalDate(value);
  return date ? date.toLocaleDateString('es-ES', { day: 'numeric', month: 'short' }) : value;
};

const daysInMonth = (year: number, month: number) => new Date(year, month + 1, 0).getDate();

const makeCalendarCells = (year: number, month: number) => {
  const firstDay = new Date(year, month, 1).getDay();
  const mondayOffset = (firstDay + 6) % 7;
  const days = daysInMonth(year, month);
  const cellCount = Math.ceil((mondayOffset + days) / 7) * 7;
  return Array.from({ length: cellCount }, (_, index) => {
    const day = index - mondayOffset + 1;
    return day >= 1 && day <= days ? new Date(year, month, day, 12) : null;
  });
};

const makeTheme = (mode: ThemeMode, palette: Palette): Theme => {
  const dark = mode === 'dark';
  return {
    dark,
    bg: dark ? '#151713' : mode === 'custom' ? palette.canvas : '#f6f5f1',
    surface: dark ? '#22251f' : '#ffffff',
    surfaceAlt: dark ? '#2b2e28' : palette.soft,
    text: dark ? '#f2f2ed' : '#292a26',
    muted: dark ? '#aaa99f' : '#92928a',
    border: dark ? '#383b34' : '#eeede7',
    accent: palette.accent,
    accentSoft: dark ? `${palette.accent}30` : palette.soft,
    green: dark ? '#78bd91' : '#56a879',
    yellow: dark ? '#e5bd63' : '#d69d24',
    red: dark ? '#ff8177' : '#d64d42',
  };
};

const importanceColor = (value: Task['importance'], theme: Theme) =>
  value === 'Alta' ? theme.red : value === 'Media' ? theme.yellow : theme.green;

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: false,
    shouldSetBadge: false,
  }),
});

export default function App() {
  return (
    <SafeAreaProvider>
      <PlannerApp />
    </SafeAreaProvider>
  );
}

function PlannerApp() {
  const [tab, setTab] = useState<Tab>('Calendario');
  const [tasks, setTasks] = useState<Task[]>(EMPTY_TASKS);
  const [subjects, setSubjects] = useState<Subject[]>(EMPTY_SUBJECTS);
  const [loaded, setLoaded] = useState(false);
  const [now, setNow] = useState(() => new Date());
  const [month, setMonth] = useState(() => new Date(new Date().getFullYear(), new Date().getMonth(), 1, 12));
  const [expanded, setExpanded] = useState(true);
  const [taskModal, setTaskModal] = useState(false);
  const [subjectModal, setSubjectModal] = useState(false);
  const [appearanceModal, setAppearanceModal] = useState(false);
  const [subjectPickerOpen, setSubjectPickerOpen] = useState(false);
  const [editingSubject, setEditingSubject] = useState<Subject | null>(null);
  const [title, setTitle] = useState('');
  const [subject, setSubject] = useState('');
  const [due, setDue] = useState(() => {
    const date = new Date();
    date.setDate(date.getDate() + 1);
    return localIso(date);
  });
  const [importance, setImportance] = useState<Task['importance']>('Media');
  const [status, setStatus] = useState<Task['status']>('Pendiente');
  const [newSubject, setNewSubject] = useState('');
  const [newSubjectTotal, setNewSubjectTotal] = useState('');
  const [newSubjectLimitPercent, setNewSubjectLimitPercent] = useState('');
  const [editSubjectTotal, setEditSubjectTotal] = useState('');
  const [editSubjectLimit, setEditSubjectLimit] = useState('');
  const [subjectFormError, setSubjectFormError] = useState('');
  const [themeMode, setThemeMode] = useState<ThemeMode>('light');
  const [paletteId, setPaletteId] = useState('coral');

  const palette = PALETTES.find((item) => item.id === paletteId) ?? PALETTES[0];
  const theme = useMemo(() => makeTheme(themeMode, palette), [themeMode, palette]);
  const styles = useMemo(() => createStyles(theme), [theme]);

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      if (Platform.OS === 'android') {
        await Notifications.setNotificationChannelAsync('recordatorios', {
          name: 'Recordatorios',
          importance: Notifications.AndroidImportance.HIGH,
        }).catch(() => undefined);
      }
      try {
        const raw = await AsyncStorage.getItem(STORAGE_KEY);
        if (raw && active) {
          const data = JSON.parse(raw);
          setTasks(Array.isArray(data.tasks) ? data.tasks : EMPTY_TASKS);
          setSubjects(Array.isArray(data.subjects)
            ? data.subjects.map((item: Partial<Subject>) => {
              const total = Math.max(1, Number(item.total) || 100);
              const absences = Math.max(0, Number(item.absences) || 0);
              return {
                id: item.id || `${Date.now()}-${Math.random()}`,
                name: item.name || 'Asignatura',
                total,
                absences,
                // Older saved subjects had no limit. Preserve their current data and
                // use a 20% limit for future absence entries.
                maxAbsences: Math.max(absences, Number.isFinite(item.maxAbsences) ? Number(item.maxAbsences) : Math.floor(total * 0.2)),
              };
            })
            : EMPTY_SUBJECTS);
          setThemeMode(data.themeMode === 'dark' || data.themeMode === 'custom' ? data.themeMode : 'light');
          setPaletteId(PALETTES.some((item) => item.id === data.paletteId) ? data.paletteId : 'coral');
        }
      } catch {
        // A corrupt saved value should not prevent opening the planner.
      }
      if (active) setLoaded(true);
    })();
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (loaded) {
      AsyncStorage.setItem(STORAGE_KEY, JSON.stringify({ tasks, subjects, themeMode, paletteId })).catch(() => undefined);
    }
  }, [tasks, subjects, themeMode, paletteId, loaded]);

  const ordered = useMemo(
    () => [...tasks].filter((task) => task.status !== 'Entregada').sort((a, b) => a.due.localeCompare(b.due)),
    [tasks],
  );
  const cells = useMemo(() => makeCalendarCells(month.getFullYear(), month.getMonth()), [month]);

  const openTaskModal = () => {
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    setTitle('');
    setSubject('');
    setSubjectPickerOpen(false);
    setDue(localIso(tomorrow));
    setImportance('Media');
    setStatus('Pendiente');
    setTaskModal(true);
  };

  const addTask = async () => {
    if (!title.trim() || !parseLocalDate(due)) {
      Alert.alert('Revisa los datos', 'Añade un nombre y una fecha real con formato AAAA-MM-DD.');
      return;
    }
    const item: Task = {
      id: `${Date.now()}`,
      title: title.trim(),
      subject: subject.trim() || 'General',
      due,
      importance,
      status,
    };
    setTasks((current) => [...current, item]);

    const permission = await Notifications.requestPermissionsAsync().catch(() => null);
    let reminderWarning = '';
    if (permission?.granted) {
      const reminderDate = parseLocalDate(due);
      if (reminderDate) reminderDate.setHours(9, 0, 0, 0);
      if (reminderDate && reminderDate.getTime() > Date.now()) {
        await Notifications.scheduleNotificationAsync({
          content: { title: 'Recordatorio de clase', body: `${item.title} · ${item.subject}` },
          trigger: {
            type: Notifications.SchedulableTriggerInputTypes.DATE,
            date: reminderDate,
            channelId: 'recordatorios',
          },
        }).catch(() => {
          reminderWarning = 'No se pudo programar el aviso. Comprueba los permisos de notificaciones en Ajustes.';
        });
      }
    } else {
      reminderWarning = 'La tarea se guardó, pero no habrá aviso porque las notificaciones están desactivadas.';
    }
    setTaskModal(false);
    if (reminderWarning) Alert.alert('Tarea guardada', reminderWarning);
  };

  const addSubject = () => {
    const total = Number(newSubjectTotal);
    const limitPercent = Number(newSubjectLimitPercent.replace(',', '.'));
    if (!newSubject.trim() || !Number.isInteger(total) || total < 1 || !newSubjectLimitPercent.trim() || !Number.isFinite(limitPercent) || limitPercent < 0 || limitPercent > 100) {
      setSubjectFormError('Revisa el nombre, las clases del curso y un porcentaje entre 0 y 100.');
      return;
    }
    const maxAbsences = Math.floor(total * limitPercent / 100);
    setSubjects((current) => [...current, { id: `${Date.now()}`, name: newSubject.trim(), absences: 0, total, maxAbsences }]);
    setNewSubject('');
    setNewSubjectTotal('');
    setNewSubjectLimitPercent('');
    setSubjectFormError('');
    setSubjectModal(false);
  };

  const changeAbsence = (id: string, delta: number) => {
    const item = subjects.find((entry) => entry.id === id);
    if (item && delta > 0 && item.absences >= item.maxAbsences) {
      Alert.alert('Límite alcanzado', `El máximo permitido para ${item.name} es ${item.maxAbsences} ${item.maxAbsences === 1 ? 'falta' : 'faltas'}.`);
      return;
    }
    setSubjects((current) => current.map((entry) => entry.id === id
      ? { ...entry, absences: Math.max(0, Math.min(entry.maxAbsences, entry.absences + delta)) }
      : entry));
  };

  const beginEditSubject = (item: Subject) => {
    setEditingSubject(item);
    setEditSubjectTotal(String(item.total));
    setEditSubjectLimit(String(item.maxAbsences));
    setSubjectFormError('');
  };

  const saveSubjectEdits = () => {
    if (!editingSubject) return;
    const total = Number(editSubjectTotal);
    const maxAbsences = Number(editSubjectLimit);
    if (!Number.isInteger(total) || total < 1 || !Number.isInteger(maxAbsences) || maxAbsences < 0 || maxAbsences > total) {
      setSubjectFormError('El máximo de faltas debe ser un número entre 0 y el total de clases.');
      return;
    }
    if (editingSubject.absences > maxAbsences || editingSubject.absences > total) {
      setSubjectFormError(`Ya tienes ${editingSubject.absences} faltas. Réstalas antes de bajar el total de clases o el máximo permitido.`);
      return;
    }
    setSubjects((current) => current.map((item) => item.id === editingSubject.id ? { ...item, total, maxAbsences } : item));
    setEditingSubject(null);
    setSubjectFormError('');
  };

  const markDone = (task: Task) => Alert.alert('Marcar como entregada', `¿Has entregado «${task.title}»?`, [
    { text: 'Seguir pendiente', style: 'cancel' },
    { text: 'Sí, entregada', onPress: () => setTasks((current) => current.map((item) => item.id === task.id ? { ...item, status: 'Entregada' } : item)) },
  ]);

  const taskCard = (task: Task) => {
    const remaining = dateDistance(task.due, now);
    const color = importanceColor(task.importance, theme);
    return (
      <View style={styles.taskCard} key={task.id}>
        <View style={[styles.taskStripe, { backgroundColor: color }]} />
        <View style={styles.taskContent}>
          <View style={styles.row}>
            <Text style={styles.taskTitle}>{task.title}</Text>
            <View style={[styles.dot, { backgroundColor: color }]} />
          </View>
          <Text style={styles.taskSub}>{task.subject} · {formatDate(task.due)}</Text>
          <View style={styles.row}>
            <Text style={[styles.dueText, remaining < 0 && task.status !== 'Entregada' && styles.overdueText]}>
              {remaining < 0 ? `${Math.abs(remaining)} ${Math.abs(remaining) === 1 ? 'día' : 'días'} de retraso`
                : remaining === 0 ? 'Entrega hoy'
                  : `Quedan ${remaining} ${remaining === 1 ? 'día' : 'días'}`}
            </Text>
            {task.status !== 'Entregada' && (
              <Pressable onPress={() => markDone(task)} hitSlop={8}>
                <Text style={styles.completeLink}>Hecho ✓</Text>
              </Pressable>
            )}
          </View>
        </View>
      </View>
    );
  };

  const renderCalendar = () => (
    <>
      <View style={styles.greeting}>
        <Text style={styles.greetingTitle}>¡A por ello! ☀️</Text>
        <Text style={styles.muted}>{ordered.length} cosas en tu radar</Text>
      </View>
      <View style={styles.panel}>
        <View style={styles.monthHead}>
          <Pressable accessibilityLabel="Mes anterior" onPress={() => setMonth((value) => new Date(value.getFullYear(), value.getMonth() - 1, 1, 12))} hitSlop={10}>
            <Text style={styles.arrow}>‹</Text>
          </Pressable>
          <Text style={styles.monthTitle}>{MONTHS[month.getMonth()]} <Text style={styles.yearText}>{month.getFullYear()}</Text></Text>
          <Pressable accessibilityLabel="Mes siguiente" onPress={() => setMonth((value) => new Date(value.getFullYear(), value.getMonth() + 1, 1, 12))} hitSlop={10}>
            <Text style={styles.arrow}>›</Text>
          </Pressable>
        </View>
        <View style={styles.week}>{WEEKDAYS.map((day) => <Text key={day} style={styles.weekday}>{day}</Text>)}</View>
        <View style={styles.calendar}>
          {cells.map((date, index) => {
            const dateKey = date ? localIso(date) : '';
            const dayTasks = date ? tasks.filter((task) => task.due === dateKey) : [];
            const isToday = !!date && dateKey === localIso(now);
            return (
              <View key={dateKey || `empty-${index}`} style={styles.dayCell}>
                <View style={[styles.dayNumber, isToday && styles.today]}>
                  {date && <Text style={[styles.dayText, isToday && styles.todayText]}>{date.getDate()}</Text>}
                </View>
                <View style={styles.markers}>
                  {dayTasks.slice(0, 3).map((task) => (
                    <View key={task.id} style={[styles.marker, { backgroundColor: importanceColor(task.importance, theme) }]} />
                  ))}
                </View>
              </View>
            );
          })}
        </View>
        <View style={styles.legend}>
          {[['Tranquila', theme.green], ['Normal', theme.yellow], ['Importante', theme.red]].map(([label, color]) => (
            <View style={styles.legendItem} key={label}>
              <View style={[styles.dot, { backgroundColor: color }]} />
              <Text style={styles.legendText}>{label}</Text>
            </View>
          ))}
        </View>
      </View>
      <Pressable style={styles.disclosure} onPress={() => setExpanded((value) => !value)}>
        <View>
          <Text style={styles.sectionTitle}>Próximas entregas</Text>
          <Text style={styles.muted}>{ordered.length} tareas pendientes</Text>
        </View>
        <Text style={styles.chevron}>{expanded ? '⌃' : '⌄'}</Text>
      </Pressable>
      {expanded && (ordered.length
        ? <View style={styles.cardList}>{ordered.map(taskCard)}</View>
        : <Text style={styles.empty}>{tasks.length ? 'Todo al día. Disfruta el momento 🌿' : 'Pulsa «Añadir tarea» para empezar.'}</Text>)}
    </>
  );

  const renderTasks = () => {
    const lateTasks = tasks.filter((task) => task.status !== 'Entregada' && dateDistance(task.due, now) < 0);
    const doneTasks = tasks.filter((task) => task.status === 'Entregada');
    return (
      <>
        <Text style={styles.screenTitle}>Mis tareas</Text>
        <Text style={styles.muted}>Un paso cada vez, tú puedes.</Text>
        {(['En proceso', 'Pendiente'] as const).map((group) => {
          const list = tasks.filter((task) => task.status === group && (group !== 'Pendiente' || dateDistance(task.due, now) >= 0));
          return (
            <View key={group} style={styles.taskGroup}>
              <Text style={styles.groupTitle}>{group}<Text style={styles.groupCount}>  {list.length}</Text></Text>
              {list.length ? <View style={styles.cardList}>{list.map(taskCard)}</View> : <Text style={styles.empty}>No tienes tareas aquí ✨</Text>}
            </View>
          );
        })}
        <View style={styles.latePanel}>
          <Text style={styles.groupTitle}>Sin entregar · con retraso <Text style={styles.groupCount}>{lateTasks.length}</Text></Text>
          {lateTasks.length ? <View style={styles.cardList}>{lateTasks.map(taskCard)}</View> : <Text style={styles.empty}>Sin retrasos. ¡Buen trabajo!</Text>}
        </View>
        <View style={styles.taskGroup}>
          <Text style={styles.groupTitle}>Entregadas <Text style={styles.groupCount}>{doneTasks.length}</Text></Text>
          {doneTasks.length ? <View style={styles.cardList}>{doneTasks.map(taskCard)}</View> : <Text style={styles.empty}>Aún no has entregado tareas.</Text>}
        </View>
      </>
    );
  };

  const renderAttendance = () => (
    <>
      <Text style={styles.screenTitle}>Mi asistencia</Text>
      <Text style={styles.muted}>Cuida tu ritmo, clase a clase.</Text>
      <View style={styles.attendSummary}>
        <Text style={styles.summaryEmoji}>🌱</Text>
        <View>
          <Text style={styles.attendBig}>{subjects.reduce((total, item) => total + item.total - item.absences, 0)} clases</Text>
          <Text style={styles.muted}>presentes en total</Text>
        </View>
      </View>
      <Pressable style={styles.addSubject} onPress={() => { setSubjectFormError(''); setSubjectModal(true); }}>
        <Text style={styles.addSubjectText}>＋  Añadir asignatura</Text>
      </Pressable>
      {subjects.length === 0 && <Text style={styles.empty}>Añade tu primera asignatura para empezar a contar las faltas.</Text>}
      {subjects.map((item) => {
        const rate = item.total ? Math.round(item.absences / item.total * 100) : 0;
        const limitProgress = item.maxAbsences ? item.absences / item.maxAbsences : 0;
        const progressColor = limitProgress >= 1 ? theme.red : limitProgress >= 0.75 ? theme.yellow : theme.green;
        return (
          <View key={item.id} style={styles.subjectCard}>
            <View style={styles.row}>
              <View>
                <Text style={styles.subjectName}>{item.name}</Text>
                <Text style={styles.subjectMeta}>{item.total} clases · máximo {item.maxAbsences} faltas</Text>
              </View>
              <View style={styles.subjectActions}>
                <Pressable onPress={() => beginEditSubject(item)} style={styles.editSubjectButton}><Text style={styles.editSubjectText}>Editar</Text></Pressable>
                <Pressable onPress={() => Alert.alert('Quitar asignatura', `¿Quieres quitar ${item.name}?`, [
                  { text: 'Cancelar', style: 'cancel' },
                  { text: 'Quitar', style: 'destructive', onPress: () => setSubjects((current) => current.filter((entry) => entry.id !== item.id)) },
                ])}>
                  <Text style={styles.remove}>×</Text>
                </Pressable>
              </View>
            </View>
            <View style={styles.progressTrack}><View style={[styles.progressFill, { width: `${Math.min(rate, 100)}%`, backgroundColor: progressColor }]} /></View>
            <View style={styles.row}>
              <Text style={styles.subjectMeta}>Faltas · {item.absences}/{item.maxAbsences} del máximo</Text>
              <Text style={[styles.subjectMeta, styles.absencePercent, { color: progressColor }]}>{rate}% de las clases</Text>
            </View>
            <View style={[styles.row, styles.counterRow]}>
              <Text style={styles.subjectMeta}>Faltas acumuladas</Text>
              <View style={styles.counter}>
                <Pressable onPress={() => changeAbsence(item.id, -1)} style={styles.counterButton}><Text style={styles.counterLabel}>−</Text></Pressable>
                <Text style={styles.counterValue}>{item.absences}</Text>
                <Pressable disabled={item.absences >= item.maxAbsences} onPress={() => changeAbsence(item.id, 1)} style={[styles.counterButton, item.absences >= item.maxAbsences && styles.disabledCounter]}><Text style={styles.counterLabel}>＋</Text></Pressable>
              </View>
            </View>
            {item.absences >= item.maxAbsences && <Text style={styles.limitReached}>Has alcanzado el máximo permitido.</Text>}
          </View>
        );
      })}
    </>
  );

  const renderTaskModal = () => (
    <Modal visible={taskModal} transparent animationType="slide" onRequestClose={() => setTaskModal(false)}>
      <KeyboardAvoidingView style={styles.modalShade} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.modalScroll} keyboardShouldPersistTaps="handled">
          <View style={styles.modalCard}>
            <View style={styles.modalTop}>
              <Text style={styles.modalTitle}>Nueva tarea</Text>
              <Pressable onPress={() => setTaskModal(false)}><Text style={styles.remove}>×</Text></Pressable>
            </View>
            <Text style={styles.label}>¿Qué tienes que hacer?</Text>
            <TextInput style={styles.input} placeholder="Ej. Preparar exposición" placeholderTextColor={theme.muted} value={title} onChangeText={setTitle} />
            <Text style={styles.label}>Asignatura</Text>
            <Pressable style={styles.pickerButton} onPress={() => setSubjectPickerOpen((open) => !open)}>
              <Text style={[styles.pickerText, !subject && styles.pickerPlaceholder]}>{subject || 'Selecciona una asignatura'}</Text>
              <Text style={styles.pickerChevron}>{subjectPickerOpen ? '⌃' : '⌄'}</Text>
            </Pressable>
            {subjectPickerOpen && (
              <ScrollView style={styles.dropdown} nestedScrollEnabled keyboardShouldPersistTaps="handled">
                {subjects.map((item) => (
                  <Pressable key={item.id} style={styles.dropdownOption} onPress={() => { setSubject(item.name); setSubjectPickerOpen(false); }}>
                    <Text style={styles.choiceText}>{item.name}</Text>
                    {subject === item.name && <Text style={[styles.paletteCheck, { color: theme.accent }]}>✓</Text>}
                  </Pressable>
                ))}
                <Pressable style={styles.dropdownOption} onPress={() => { setSubject('General'); setSubjectPickerOpen(false); }}>
                  <Text style={styles.choiceText}>Sin asignatura · General</Text>
                  {subject === 'General' && <Text style={[styles.paletteCheck, { color: theme.accent }]}>✓</Text>}
                </Pressable>
                {subjects.length === 0 && <Text style={styles.dropdownHint}>Añade tus asignaturas desde la pestaña Asistencia.</Text>}
              </ScrollView>
            )}
            <Text style={styles.label}>Fecha de entrega · AAAA-MM-DD</Text>
            <TextInput style={styles.input} value={due} onChangeText={setDue} placeholder="2026-06-30" placeholderTextColor={theme.muted} />
            <Text style={styles.label}>Importancia</Text>
            <View style={styles.choiceRow}>
              {(['Baja', 'Media', 'Alta'] as const).map((value) => {
                const color = importanceColor(value, theme);
                return (
                  <Pressable key={value} onPress={() => setImportance(value)} style={[styles.choice, importance === value && { borderColor: color, backgroundColor: `${color}20` }]}>
                    <View style={[styles.dot, { backgroundColor: color }]} /><Text style={styles.choiceText}>{value}</Text>
                  </Pressable>
                );
              })}
            </View>
            <Text style={styles.label}>Estado</Text>
            <View style={styles.choiceRow}>
              {(['En proceso', 'Pendiente'] as const).map((value) => (
                <Pressable key={value} onPress={() => setStatus(value)} style={[styles.choice, status === value && styles.selectedChoice]}>
                  <Text style={styles.choiceText}>{value}</Text>
                </Pressable>
              ))}
            </View>
            <Pressable style={styles.saveButton} onPress={addTask}><Text style={styles.saveText}>Guardar tarea</Text></Pressable>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </Modal>
  );

  const renderSubjectModal = () => (
    <Modal visible={subjectModal} transparent animationType="slide" onRequestClose={() => { setSubjectModal(false); setSubjectFormError(''); }}>
      <View style={styles.modalShade}>
        <View style={styles.modalCard}>
          <View style={styles.modalTop}>
            <Text style={styles.modalTitle}>Nueva asignatura</Text>
            <Pressable onPress={() => { setSubjectModal(false); setSubjectFormError(''); }}><Text style={styles.remove}>×</Text></Pressable>
          </View>
          <Text style={styles.label}>Nombre de la asignatura</Text>
          <TextInput style={styles.input} value={newSubject} onChangeText={setNewSubject} placeholder="Ej. Física" placeholderTextColor={theme.muted} />
          <Text style={styles.label}>Clases durante el curso</Text>
          <TextInput style={styles.input} value={newSubjectTotal} onChangeText={setNewSubjectTotal} keyboardType="number-pad" placeholder="Ej. 100" placeholderTextColor={theme.muted} />
          <Text style={styles.label}>Porcentaje máximo de faltas permitido</Text>
          <TextInput style={styles.input} value={newSubjectLimitPercent} onChangeText={setNewSubjectLimitPercent} keyboardType="decimal-pad" placeholder="Ej. 20" placeholderTextColor={theme.muted} />
          <Text style={styles.formHint}>
            Máximo: {Number.isInteger(Number(newSubjectTotal)) && Number(newSubjectTotal) > 0 && newSubjectLimitPercent.trim().length > 0 && Number.isFinite(Number(newSubjectLimitPercent.replace(',', '.')))
              ? Math.floor(Number(newSubjectTotal) * Number(newSubjectLimitPercent.replace(',', '.')) / 100)
              : '—'} faltas
          </Text>
          {!!subjectFormError && <Text style={styles.formError}>{subjectFormError}</Text>}
          <Pressable style={styles.saveButton} onPress={addSubject}><Text style={styles.saveText}>Añadir asignatura</Text></Pressable>
        </View>
      </View>
    </Modal>
  );

  const renderEditSubjectModal = () => (
    <Modal visible={!!editingSubject} transparent animationType="slide" onRequestClose={() => { setEditingSubject(null); setSubjectFormError(''); }}>
      <View style={styles.modalShade}>
        <View style={styles.modalCard}>
          <View style={styles.modalTop}>
            <View>
              <Text style={styles.modalTitle}>Editar asignatura</Text>
              <Text style={styles.muted}>{editingSubject?.name}</Text>
            </View>
            <Pressable onPress={() => { setEditingSubject(null); setSubjectFormError(''); }}><Text style={styles.remove}>×</Text></Pressable>
          </View>
          <Text style={styles.label}>Clases durante el curso</Text>
          <TextInput style={styles.input} value={editSubjectTotal} onChangeText={setEditSubjectTotal} keyboardType="number-pad" />
          <Text style={styles.label}>Máximo de faltas permitidas</Text>
          <TextInput style={styles.input} value={editSubjectLimit} onChangeText={setEditSubjectLimit} keyboardType="number-pad" />
          <Text style={styles.formHint}>Faltas registradas: {editingSubject?.absences ?? 0}</Text>
          {!!subjectFormError && <Text style={styles.formError}>{subjectFormError}</Text>}
          <Pressable style={styles.saveButton} onPress={saveSubjectEdits}><Text style={styles.saveText}>Guardar cambios</Text></Pressable>
        </View>
      </View>
    </Modal>
  );

  const renderAppearanceModal = () => (
    <Modal visible={appearanceModal} transparent animationType="fade" onRequestClose={() => setAppearanceModal(false)}>
      <View style={[styles.modalShade, styles.appearanceShade]}>
        <View style={styles.appearanceCard}>
          <View style={styles.modalTop}>
            <View>
              <Text style={styles.modalTitle}>Apariencia</Text>
              <Text style={styles.muted}>Elige cómo quieres ver tu espacio.</Text>
            </View>
            <Pressable onPress={() => setAppearanceModal(false)}><Text style={styles.remove}>×</Text></Pressable>
          </View>
          <Text style={styles.label}>Modo</Text>
          <View style={styles.modeRow}>
            {([
              ['light', 'Claro'], ['dark', 'Oscuro'], ['custom', 'Personalizado'],
            ] as [ThemeMode, string][]).map(([value, label]) => (
              <Pressable key={value} onPress={() => setThemeMode(value)} style={[styles.modeOption, themeMode === value && styles.selectedChoice]}>
                <Text style={styles.choiceText}>{label}</Text>
              </Pressable>
            ))}
          </View>
          <Text style={styles.label}>Paleta de color</Text>
          <View style={styles.paletteList}>
            {PALETTES.map((item) => (
              <Pressable key={item.id} onPress={() => { setPaletteId(item.id); if (themeMode === 'light') setThemeMode('custom'); }} style={[styles.paletteOption, paletteId === item.id && styles.paletteSelected]}>
                <View style={[styles.paletteSwatch, { backgroundColor: item.accent }]} />
                <Text style={styles.choiceText}>{item.name}</Text>
                {paletteId === item.id && <Text style={[styles.paletteCheck, { color: item.accent }]}>✓</Text>}
              </Pressable>
            ))}
          </View>
          <Text style={styles.appearanceHint}>La paleta se puede combinar con el modo oscuro.</Text>
        </View>
      </View>
    </Modal>
  );

  if (!loaded) {
    return (
      <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
        <StatusBar style={theme.dark ? 'light' : 'dark'} />
        <View style={styles.loading}>
          <ActivityIndicator size="small" color={theme.accent} />
          <Text style={styles.loadingText}>Preparando tus datos…</Text>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <StatusBar style={theme.dark ? 'light' : 'dark'} />
      <View style={styles.page}>
        <View style={styles.header}>
          <View>
            <Text style={styles.eyebrow}>TU ESPACIO DE ESTUDIO</Text>
            <Text style={styles.brand}>Clase<Text style={{ color: theme.accent }}> viva</Text></Text>
          </View>
          <Pressable accessibilityLabel="Apariencia" onPress={() => setAppearanceModal(true)} style={styles.avatar}>
            <Text style={[styles.avatarText, { color: theme.accent }]}>◐</Text>
          </Pressable>
        </View>
        <ScrollView style={styles.mainScroll} contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
          {tab === 'Calendario' ? renderCalendar() : tab === 'Tareas' ? renderTasks() : renderAttendance()}
        </ScrollView>
        <View style={styles.bottomDock}>
          <Pressable style={styles.addTaskButton} onPress={openTaskModal}>
            <Text style={styles.addTaskButtonText}>＋  Añadir tarea</Text>
          </Pressable>
          <View style={styles.nav}>
            {(['Calendario', 'Tareas', 'Asistencia'] as const).map((name, index) => (
              <Pressable key={name} onPress={() => setTab(name)} style={styles.navButton}>
                <Text style={[styles.navIcon, tab === name && styles.navActive]}>{['▦', '☷', '◉'][index]}</Text>
                <Text style={[styles.navText, tab === name && styles.navActive]}>{name}</Text>
              </Pressable>
            ))}
          </View>
        </View>
      </View>
      {renderTaskModal()}
      {renderSubjectModal()}
      {renderEditSubjectModal()}
      {renderAppearanceModal()}
    </SafeAreaView>
  );
}

const createStyles = (theme: Theme) => StyleSheet.create({
  safe: { flex: 1, backgroundColor: theme.bg },
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12 },
  loadingText: { fontSize: 12, color: theme.muted },
  page: { flex: 1, backgroundColor: theme.bg },
  header: { minHeight: 76, paddingHorizontal: 22, paddingTop: 9, paddingBottom: 12, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  eyebrow: { fontSize: 9, fontWeight: '800', letterSpacing: 2, color: theme.muted },
  brand: { fontSize: 27, fontWeight: '900', color: theme.text, letterSpacing: -1 },
  avatar: { width: 42, height: 42, borderRadius: 15, backgroundColor: theme.accentSoft, alignItems: 'center', justifyContent: 'center' },
  avatarText: { fontSize: 24, fontWeight: '700' },
  mainScroll: { flex: 1 },
  scrollContent: { paddingHorizontal: 18, paddingTop: 5, paddingBottom: 20 },
  greeting: { paddingVertical: 6, marginBottom: 15 },
  greetingTitle: { fontSize: 23, fontWeight: '800', color: theme.text },
  muted: { fontSize: 12, color: theme.muted, marginTop: 4 },
  panel: { backgroundColor: theme.surface, borderRadius: 24, padding: 17, shadowColor: '#302719', shadowOpacity: theme.dark ? 0 : 0.04, shadowRadius: 14, elevation: theme.dark ? 0 : 2 },
  monthHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 },
  monthTitle: { fontSize: 17, fontWeight: '800', textTransform: 'capitalize', color: theme.text },
  yearText: { color: theme.muted },
  arrow: { fontSize: 28, color: theme.muted, paddingHorizontal: 7 },
  week: { flexDirection: 'row', marginBottom: 9 },
  weekday: { width: '14.2857%', textAlign: 'center', fontSize: 10, fontWeight: '700', color: theme.muted },
  calendar: { flexDirection: 'row', flexWrap: 'wrap' },
  dayCell: { width: '14.2857%', height: 42, alignItems: 'center', paddingTop: 2 },
  dayNumber: { width: 29, height: 29, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  today: { backgroundColor: theme.accent },
  dayText: { fontSize: 12, color: theme.text },
  todayText: { color: '#ffffff', fontWeight: '800' },
  markers: { height: 7, flexDirection: 'row', gap: 2, marginTop: 1 },
  marker: { width: 4, height: 4, borderRadius: 3 },
  legend: { borderTopWidth: 1, borderColor: theme.border, paddingTop: 13, marginTop: 6, flexDirection: 'row', justifyContent: 'space-around' },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  dot: { width: 7, height: 7, borderRadius: 5 },
  legendText: { fontSize: 10, color: theme.muted },
  disclosure: { marginTop: 24, marginBottom: 13, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  sectionTitle: { fontSize: 17, fontWeight: '800', color: theme.text },
  chevron: { fontSize: 24, color: theme.muted },
  cardList: { gap: 10 },
  taskCard: { backgroundColor: theme.surface, borderRadius: 16, flexDirection: 'row', overflow: 'hidden', minHeight: 78 },
  taskStripe: { width: 4 },
  taskContent: { flex: 1, paddingHorizontal: 13, paddingVertical: 11 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  taskTitle: { fontSize: 13, fontWeight: '700', color: theme.text, flex: 1 },
  taskSub: { fontSize: 10, color: theme.muted, marginTop: 4, marginBottom: 8 },
  dueText: { fontSize: 10, fontWeight: '700', color: theme.muted },
  overdueText: { color: theme.red },
  completeLink: { fontSize: 10, color: theme.accent, fontWeight: '700' },
  empty: { color: theme.muted, fontSize: 12, paddingVertical: 14 },
  screenTitle: { fontSize: 26, fontWeight: '900', color: theme.text, marginTop: 5 },
  taskGroup: { marginTop: 22 },
  groupTitle: { fontSize: 16, fontWeight: '800', color: theme.text, marginBottom: 11 },
  groupCount: { color: theme.muted, fontSize: 13 },
  latePanel: { marginTop: 22, backgroundColor: theme.surfaceAlt, borderRadius: 19, padding: 14 },
  attendSummary: { marginTop: 22, backgroundColor: theme.surfaceAlt, borderRadius: 22, padding: 18, flexDirection: 'row', alignItems: 'center', gap: 13 },
  summaryEmoji: { fontSize: 27 },
  attendBig: { fontSize: 19, fontWeight: '800', color: theme.text },
  addSubject: { marginTop: 17, marginBottom: 14, backgroundColor: theme.accent, paddingVertical: 13, borderRadius: 15, alignItems: 'center' },
  addSubjectText: { color: '#ffffff', fontWeight: '700', fontSize: 12 },
  subjectCard: { backgroundColor: theme.surface, borderRadius: 19, padding: 16, marginBottom: 11 },
  subjectName: { fontSize: 15, fontWeight: '800', color: theme.text },
  subjectMeta: { fontSize: 10, color: theme.muted, marginTop: 5 },
  absencePercent: { textAlign: 'right' },
  subjectActions: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  editSubjectButton: { backgroundColor: theme.surfaceAlt, borderRadius: 9, paddingHorizontal: 10, paddingVertical: 6 },
  editSubjectText: { color: theme.accent, fontSize: 10, fontWeight: '800' },
  remove: { fontSize: 24, color: theme.muted, paddingHorizontal: 4 },
  progressTrack: { height: 8, borderRadius: 8, backgroundColor: theme.border, marginTop: 17, marginBottom: 9, overflow: 'hidden' },
  progressFill: { height: 8, borderRadius: 8 },
  counter: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  counterButton: { height: 28, width: 28, borderRadius: 9, backgroundColor: theme.surfaceAlt, alignItems: 'center', justifyContent: 'center' },
  counterLabel: { fontSize: 16, color: theme.text },
  counterValue: { fontSize: 12, fontWeight: '700', color: theme.text, minWidth: 17, textAlign: 'center' },
  counterRow: { marginTop: 8 },
  limitReached: { color: theme.red, fontSize: 10, fontWeight: '700', marginTop: 8 },
  disabledCounter: { opacity: 0.4 },
  bottomDock: { backgroundColor: theme.surface, paddingHorizontal: 18, paddingTop: 10, borderTopWidth: 1, borderColor: theme.border },
  addTaskButton: { height: 44, borderRadius: 14, backgroundColor: theme.accent, alignItems: 'center', justifyContent: 'center' },
  addTaskButtonText: { color: '#ffffff', fontSize: 13, fontWeight: '800' },
  nav: { height: 57, flexDirection: 'row', justifyContent: 'space-around', alignItems: 'center' },
  navButton: { minWidth: 80, alignItems: 'center', gap: 3, paddingVertical: 4 },
  navIcon: { fontSize: 17, color: theme.muted },
  navText: { fontSize: 9, color: theme.muted },
  navActive: { color: theme.accent, fontWeight: '800' },
  modalShade: { flex: 1, backgroundColor: '#0008', justifyContent: 'flex-end' },
  modalScroll: { flexGrow: 1, justifyContent: 'flex-end' },
  modalCard: { backgroundColor: theme.bg, borderTopLeftRadius: 26, borderTopRightRadius: 26, padding: 22, paddingBottom: 30 },
  modalTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 },
  modalTitle: { fontSize: 21, fontWeight: '900', color: theme.text },
  label: { fontSize: 11, fontWeight: '700', color: theme.muted, marginTop: 10, marginBottom: 6 },
  input: { backgroundColor: theme.surface, borderRadius: 12, paddingHorizontal: 13, paddingVertical: 11, fontSize: 13, color: theme.text, borderWidth: 1, borderColor: theme.border },
  pickerButton: { minHeight: 44, backgroundColor: theme.surface, borderRadius: 12, paddingHorizontal: 13, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderWidth: 1, borderColor: theme.border },
  pickerText: { color: theme.text, fontSize: 13 },
  pickerPlaceholder: { color: theme.muted },
  pickerChevron: { color: theme.muted, fontSize: 18 },
  dropdown: { marginTop: 5, maxHeight: 170, borderRadius: 12, backgroundColor: theme.surface, borderWidth: 1, borderColor: theme.border, overflow: 'hidden' },
  dropdownOption: { minHeight: 42, paddingHorizontal: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderBottomWidth: 1, borderColor: theme.border },
  dropdownHint: { fontSize: 11, color: theme.muted, padding: 11 },
  choiceRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 2 },
  choice: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 9, borderRadius: 11, borderWidth: 1, borderColor: theme.border, backgroundColor: theme.surface },
  choiceText: { fontSize: 11, color: theme.text },
  selectedChoice: { borderColor: theme.accent, backgroundColor: theme.accentSoft },
  saveButton: { backgroundColor: theme.accent, borderRadius: 14, alignItems: 'center', padding: 14, marginTop: 22 },
  saveText: { color: '#ffffff', fontSize: 13, fontWeight: '800' },
  formHint: { color: theme.muted, fontSize: 11, marginTop: 8 },
  formError: { color: theme.red, fontSize: 11, marginTop: 8 },
  appearanceShade: { justifyContent: 'center', paddingHorizontal: 20 },
  appearanceCard: { backgroundColor: theme.bg, borderRadius: 24, padding: 20 },
  modeRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  modeOption: { flexGrow: 1, alignItems: 'center', paddingHorizontal: 10, paddingVertical: 11, borderRadius: 12, borderWidth: 1, borderColor: theme.border, backgroundColor: theme.surface },
  paletteList: { gap: 8 },
  paletteOption: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 11, borderRadius: 12, borderWidth: 1, borderColor: theme.border, backgroundColor: theme.surface },
  paletteSelected: { borderColor: theme.accent },
  paletteSwatch: { width: 19, height: 19, borderRadius: 7 },
  paletteCheck: { marginLeft: 'auto', fontSize: 16, fontWeight: '800' },
  appearanceHint: { fontSize: 10, color: theme.muted, marginTop: 12 },
});
