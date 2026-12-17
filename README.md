# Lower Saxony AgriGIS

A university **Distributed GIS** prototype for agricultural field monitoring in **Lower Saxony, Germany**.

## Project Overview

Lower Saxony AgriGIS is a web-based GIS application designed to support farmers in monitoring their agricultural fields. The system combines spatial field data, weather observations from **DWD**, and satellite data from **Sentinel-2** to analyse field conditions and vegetation.

The project demonstrates how different distributed GIS components and external data services can be connected through a single web application. Users can register, select or draw their fields, enter cultivation information, receive crop and cultivation suggestions, monitor their fields during later visits, analyse vegetation using **NDVI**, and generate downloadable reports.

---

## Project Workflow

The application follows this workflow:

1. **User Registration**
   - The user creates an account and logs into the application.

2. **Field Selection**
   - The user selects or draws an agricultural field on the map.
   - The field geometry is stored in **PostGIS**.

3. **Cultivation Information**
   - The user enters the cultivation date.
   - The system analyses environmental conditions and suggests suitable crops and a suitable cultivation period.

4. **Field Monitoring**
   - The user can open a saved field and enter the actual visiting date.
   - The system determines the next recommended monitoring visit.

5. **Weather and Satellite Analysis**
   - Weather observations such as temperature and humidity are obtained from **DWD**.
   - Sentinel-2 satellite imagery is retrieved for the selected field.
   - **NDVI** is used to analyse vegetation condition.

6. **Crop Condition**
   - The current vegetation condition is represented using:
     - **Green** – good vegetation condition
     - **Yellow** – moderate vegetation condition
     - **Red** – low vegetation condition / possible crop stress

7. **Comparison and Reports**
   - At the appropriate monitoring visit, the current field condition can be compared with the previous visit.
   - The user can download a **Land Summary** and a **Crop Condition Comparison Report**.

## Limitations

This project is a **university prototype** and is not intended to provide professional agricultural advice.

- Weather and satellite analysis depends on the availability and quality of external DWD and Sentinel-2 data.
- NDVI is used as an indicator of vegetation condition, not as a complete crop-health diagnosis.
- Crop suggestions are based on the environmental criteria implemented in this prototype.
- The system does not provide professional fertilizer, irrigation, or yield recommendations.
- Satellite observations may be affected by cloud cover and acquisition availability.
- The application is currently designed for local academic demonstration rather than large-scale production use.

---

## System Architecture

                    Web Browser
                 HTML / CSS / JS
                      Leaflet
                         |
                      HTTP
                         |
                  Python Flask
                 /      |       \
                /       |        \
          PostGIS      DWD     Sentinel-2
          Database    Weather    Satellite
                \       |        /
                 \      |       /
                  GIS Analysis
                       |
              Crop Condition
                 + Reports
