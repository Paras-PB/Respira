import { useState } from 'react';
import { CheckCircle2, UserRound } from 'lucide-react';
import type { PatientProfile } from '../types';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

interface ProfileViewProps {
  profile: PatientProfile;
  onSaveProfile: (profile: PatientProfile) => void;
}

export function ProfileView({ profile, onSaveProfile }: ProfileViewProps) {
  const [name, setName] = useState(profile.name);
  const [age, setAge] = useState(profile.age > 0 ? String(profile.age) : '');
  const [condition, setCondition] = useState(profile.condition);
  const [sleepStartHour, setSleepStartHour] = useState(profile.sleepStartHour);
  const [sleepEndHour, setSleepEndHour] = useState(profile.sleepEndHour);
  const [city, setCity] = useState(profile.city);
  const [saved, setSaved] = useState(false);

  const hourOptions = Array.from({ length: 24 }, (_, h) => h);
  const pad = (h: number) => String(h).padStart(2, '0');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const parsedAge = Number.parseInt(age, 10);
    onSaveProfile({
      name: name.trim(),
      age: Number.isFinite(parsedAge) && parsedAge > 0 ? parsedAge : 0,
      condition: condition.trim(),
      sleepStartHour,
      sleepEndHour,
      city: city.trim(),
    });
    setSaved(true);
    window.setTimeout(() => setSaved(false), 3000);
  };

  const inputClass = 'rounded-xl px-3.5';
  const labelClass = 'block text-sm font-medium text-white mb-2';

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold text-white tracking-tight">Your Profile</h2>
        <p className="text-sm text-slate-400 mt-0.5">
          Used in the greeting and the Doctor Brief. Saved only on this device.
        </p>
      </div>

      {saved && (
        <div className="flex items-center gap-2 p-3.5 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-200 text-sm">
          <CheckCircle2 className="h-4 w-4" />
          Profile saved on this device.
        </div>
      )}

      <Card className="max-w-2xl p-6">
      <form onSubmit={handleSubmit} className="space-y-5">
        <div>
          <Label htmlFor="profile-name" className={labelClass}>Name</Label>
          <Input
            id="profile-name"
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Your name"
            autoComplete="name"
            className={inputClass}
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <Label htmlFor="profile-age" className={labelClass}>Age</Label>
            <Input
              id="profile-age"
              type="number"
              min={1}
              max={120}
              value={age}
              onChange={(e) => setAge(e.target.value)}
              placeholder="e.g. 28"
              className={inputClass}
            />
          </div>
          <div>
            <Label htmlFor="profile-city" className={labelClass}>City (for air quality)</Label>
            <Input
              id="profile-city"
              type="text"
              value={city}
              onChange={(e) => setCity(e.target.value)}
              placeholder="e.g. Bhopal"
              autoComplete="address-level2"
              className={inputClass}
            />
          </div>
        </div>

        <div>
          <Label htmlFor="profile-condition" className={labelClass}>Condition / focus</Label>
          <Input
            id="profile-condition"
            type="text"
            value={condition}
            onChange={(e) => setCondition(e.target.value)}
            placeholder="e.g. Asthma, chronic cough"
            className={inputClass}
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <Label htmlFor="profile-sleep-start" className={labelClass}>Sleep starts at</Label>
            <select
              id="profile-sleep-start"
              value={sleepStartHour}
              onChange={(e) => setSleepStartHour(Number(e.target.value))}
              className={inputClass}
            >
              {hourOptions.map((h) => (
                <option key={h} value={h}>{pad(h)}:00</option>
              ))}
            </select>
          </div>
          <div>
            <Label htmlFor="profile-sleep-end" className={labelClass}>Sleep ends at</Label>
            <select
              id="profile-sleep-end"
              value={sleepEndHour}
              onChange={(e) => setSleepEndHour(Number(e.target.value))}
              className={inputClass}
            >
              {hourOptions.map((h) => (
                <option key={h} value={h}>{pad(h)}:00</option>
              ))}
            </select>
          </div>
        </div>

        <Button type="submit" size="lg" className="w-full sm:w-auto rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 text-white font-semibold shadow-lg shadow-cyan-500/20 hover:brightness-110">
          <UserRound className="h-4 w-4" />
          Save Profile
        </Button>
      </form>
      </Card>
    </div>
  );
}
