from datetime import date
import pytest
from app.services.timeline import calculate_end_date, milestones, timeline

@pytest.mark.parametrize("joining,unit,amount,custom,end", [
    (date(2026,12,1),"days",60,None,date(2027,1,29)),
    (date(2024,1,31),"months",1,None,date(2024,2,28)),
    (date(2025,1,31),"months",1,None,date(2025,2,27)),
    (date(2024,2,29),"months",12,None,date(2025,2,27)),
    (date(2026,12,29),"custom",None,1,date(2026,12,29)),
])
def test_duration(joining,unit,amount,custom,end):
    assert calculate_end_date(joining,unit,amount,custom) == end

@pytest.mark.parametrize("day,expected", [
    (date(2026,12,1),(0,0,60,"upcoming")),
    (date(2026,12,2),(1,0,60,"ongoing")),
    (date(2026,12,22),(21,20,40,"ongoing")),
    (date(2027,1,30),(60,59,1,"ongoing")),
    (date(2027,1,31),(60,60,0,"completed")),
])
def test_boundaries(day,expected):
    result=timeline(date(2026,12,2),date(2027,1,30),day)
    assert (result["current_day"],result["completed_days"],result["remaining_days"],result["internship_status"]) == expected
    assert result["total_weeks"] == 9
    assert result["progress_percentage"] == round(100 * expected[1]/60,2)

def test_milestones_and_invalid_ranges():
    assert milestones(date(2026,1,1),date(2026,2,2)) == [(1,15,date(2026,1,15)),(2,30,date(2026,1,30))]
    assert milestones(date(2026,1,1),date(2026,1,14)) == []
    with pytest.raises(ValueError): timeline(date(2026,1,2),date(2026,1,1),date(2026,1,1))
    with pytest.raises(ValueError): calculate_end_date(date(2026,1,1),"custom",None,0)
    with pytest.raises(ValueError): calculate_end_date(date(2026,1,1),"days",15,5)
