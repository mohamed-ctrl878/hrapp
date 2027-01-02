import { Link } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import { localName, type Named } from '../lib/options';

/** An employee's name, leading to their profile for anyone who may open it. */
export const EmployeeLink = ({ employee, tab }: { employee?: Named | null; tab?: string }) => {
  const scope = useAuth().user?.permissions['employees.read'];
  if (!employee || !scope || scope === 'self') return <>{localName(employee)}</>;
  return <Link to={`/employees/${employee.id}${tab ? `?tab=${tab}` : ''}`}>{localName(employee)}</Link>;
};
