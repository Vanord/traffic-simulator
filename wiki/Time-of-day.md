Under **Time of day** in the **City** tab you choose when the simulation takes place.

- **One time that stays:** night, morning rush, school run, midday or evening rush.
- **A whole day:** a weekday with schools open or closed, a Saturday, a Sunday, or Christmas shopping.

## A whole day

![A weekday, hour by hour, with the hours when most vehicles are held up](images/whole-day.jpg)

Drag the slider under **Clock** to go to another hour. **One hour takes** sets how much traffic is simulated for each hour: 5, 10 or 15 minutes. Shorter hours are quicker to watch, but queues have less time to grow.

**Show when it jams** runs the day and shows in which hours most vehicles are held up. Click an hour to go there.

## Your own day

Press **See or change this day**, and then **Make a copy I can change**.

Each kind of place has a row with 24 bars. Click a row, then draw across its bars to say how busy that place is in each hour. 100% is its busiest hour on an ordinary weekday. Homes have no row, because their traffic follows from where people go.

### Your own times and amounts

![The editor for your own times](images/own-times.jpg)

To say exactly how much traffic there is, choose **My own times and amounts…** in the list, or press **Set the amount by time** in a day of your own.

- Each time starts where the one before it ends.
- **+** cuts a time in two, and **−** removes it.
- 100% is the usual traffic of the map at midday.

For example, set 250% from 7:45 to 8:30. Above about 150%, streets can lock up and stay jammed for hours.

### Save a day to a file

**Save this day to a file** makes a small JSON file, and **Load a day from a file** brings it in again, on any map. You can also write one by hand:

```json
{
  "city-traffic-day": 1,
  "name": "School morning",
  "times": [
    {"from": "0:00", "to": "7:45", "percent": 60},
    {"from": "7:45", "to": "8:30", "percent": 250},
    {"from": "8:30", "to": "24:00", "percent": 100}
  ]
}
```

Only `from` and `percent` count. `to` is there for people who read the file.

## Your own kinds of place

**Add a kind of place** is for anything with its own hours, such as a stadium or a market. Say how many vehicles arrive in an hour at 100%, how long they stay, and draw its hours. Then [draw an area](Traffic#traffic-from-one-area) and choose your kind under **What is here**.
