import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import RideSearchForm, { searchProblem } from './RideSearchForm';
import { startingSearch } from '../../utils/rideSearch';

// The form behind HomeRidePanel. It keeps what was typed when the member changes from "find" to "offer".
export default function HomeRideForm({ to, submitLabel }) {
  const navigate = useNavigate();
  const [search, setSearch] = useState(() => startingSearch());
  const [problem, setProblem] = useState('');
  function submit() {
    const wrong = searchProblem(search);
    setProblem(wrong);
    if (!wrong) navigate(to, { state: search });
  }
  return <RideSearchForm value={search} onChange={setSearch} onSubmit={submit} error={problem} submitLabel={submitLabel} />;
}
